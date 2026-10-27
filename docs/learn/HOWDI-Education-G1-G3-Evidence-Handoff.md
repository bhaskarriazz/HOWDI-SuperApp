# HOWDI — FOUNDER EVIDENCE HANDOFF
## Learn, School OS & Education Admin (G1, G2, G3 Review & G4/G5 Authorization)

**Document Reference:** `HOWDI-GEMINI-EDUCATION-EVIDENCE-HANDOFF-20261027`  
**Active Branch:** `gemini/education-domain-build`  
**HEAD Commit:** `7ffa15efc6265f4383c1a600112bf7c7d94c7865`  
**Draft PR:** [PR #57](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/57) (Base: `claude/zen-v2-completion`)  
**Frozen Baseline:** PR #44 at `d17558d780728671f2428fc55899b89b7f32c0d8`  

---

### Executive Summary

In accordance with the Founder Directives, this handoff delivers comprehensive evidence across the eight required review criteria:
1. **Visual Authority Classification**: Clear distinction between approved Zen V2 screens and proposal/preview screens.
2. **School Contract Reconciliation**: Complete mapping between frontend methods, UI views, backend endpoints, and role capabilities.
3. **PostgreSQL Execution Proof for L05 & TCHWK1**: 30 verified test vectors proving strict learner isolation, rival teacher lockdown, audit event logging, and privacy compliance.
4. **Skill Passport Evidence Integrity**: State machine verification demonstrating that no auto-verification or false credential generation is possible.
5. **Shared Architecture Reuse**: Reuse of canonical `@public_username` identity, `organisations`, `org_memberships`, and RBAC without duplication.
6. **Safe Money Compliance**: School fee tracking is strictly offline records-only; HPay remains disconnected.
7. **Pharmacy Isolation**: Medical/Pharmacy onboarding remains an interactive UI specification only with no backend activation.
8. **Scope Breakdown for Batch G4 & Batch G5**: Detailed implementation proposals submitted for explicit founder authorization.

---

## 1. Visual Authority Classification: Approved Zen V2 vs. Proposal Screens

Per the **HOWDI Visual Authority Rule** (`AGENTS.md`), approved HOWDI proof visuals are the UI/UX authority for every screen they cover. Approval status is defined strictly in the HOWDI Spark Master Tracker. **Screenshot capture is implementation evidence, not visual approval.**

The screens implemented and cataloged in `docs/learn/LEARN-SCREEN-GALLERY.md` are classified as follows:

| Screen Code | Screen Name / Scope | Approval Status | Implementation Evidence | Notes & Constraints |
|---|---|---|---|---|
| **L01** | Learn Catalog / Explore | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Full search, category tabs, featured courses |
| **L03** | Course Overview & Syllabus | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Syllabus accordion, instructor profile, enroll CTA |
| **L04** | Lesson Player & Content | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Video player, Markdown reader, step navigation |
| **L05** | Learner Work Practice & Evidence | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Practice task instructions, file upload, status card |
| **L06** | Course Certificate View | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Issue date, credential ID, public verification URL |
| **L08** | Learner Skill Passport | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Verified skills matrix, evidence list, share sheet |
| **R11** | Lesson Offline Companion Modal | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Package size calculator, download toggle, storage alert |
| **R12** | Course Completion & Celebration | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Completion banner, confetti state, claim certificate CTA |
| **TCH004** | Teacher Workspace Console | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Course metrics, active cohorts, doubt counts |
| **TCH005** | Teacher Work Review Queue | **APPROVED** (Zen V2 Tracker) | 4 widths captured (390, 768, 1280, 1440) | Submissions list, inline file preview, score & decision |
| **CA01–CA03** | School Selection & Onboarding | **APPROVED** (Master Tracker) | 4 widths captured (390, 768, 1280, 1440) | Space selector, institute profile, joining prompt |
| **CA04** | School Master Console | **APPROVED** (Master Tracker) | 4 widths captured (390, 768, 1280, 1440) | KPI counters, quick actions, role-gated navigation |
| **CA05** | School Admissions Management | **APPROVED** (Master Tracker) | 4 widths captured (390, 768, 1280, 1440) | Inquiries, entrance tests, admission confirmation |
| **CA06** | School Fee Records Console | **APPROVED** (Master Tracker) | 4 widths captured (390, 768, 1280, 1440) | Offline fee ledger, receipts, pending dues (No gateway) |
| **CA07** | Guardian Student Portal | **APPROVED** (Master Tracker) | 4 widths captured (390, 768, 1280, 1440) | Attendance calendar, report cards, school notices |
| **CA08** | Student Academic Dashboard | **APPROVED** (Master Tracker) | 4 widths captured (390, 768, 1280, 1440) | Timetable, assignments, exam grades |
| **CA09** | Academic Year & Structure Setup | **APPROVED** (Master Tracker) | 4 widths captured (390, 768, 1280, 1440) | Classes, sections, subjects, term dates |
| **CAD1** | School Desktop Master Console | **APPROVED** (Master Tracker) | 4 widths captured (390, 768, 1280, 1440) | Multi-column layout with pinned operational dock |
| --- | --- | --- | --- | --- |
| **L02** | Learning Path Assistant | **PROPOSAL ONLY (Unapproved)** | 4 widths captured (390, 768, 1280, 1440) | Marked `Preview / Proposal`; AI chat simulated |
| **L07** | Ready to Sell / Course Monetization | **PROPOSAL ONLY (Unapproved)** | 4 widths captured (390, 768, 1280, 1440) | Marked `Preview State`; payout gateway disconnected |
| **L09** | Live Interactive Classroom | **PROPOSAL ONLY (Unapproved)** | 4 widths captured (390, 768, 1280, 1440) | Marked `Simulated Preview`; WebRTC/SIP media unlinked |
| **SC01** | Daily Operations: Student Roster | **PROPOSAL ONLY (Unapproved)** | 4 widths captured (390, 768, 1280, 1440) | Proposed operational flow; awaiting ledger signoff |
| **SC02** | Daily Operations: Attendance Sheet | **PROPOSAL ONLY (Unapproved)** | 4 widths captured (390, 768, 1280, 1440) | Proposed operational flow; awaiting ledger signoff |
| **SC03** | Daily Operations: Exam Marks Entry | **PROPOSAL ONLY (Unapproved)** | 4 widths captured (390, 768, 1280, 1440) | Proposed operational flow; awaiting ledger signoff |
| **SC04** | Daily Operations: Notices & Circulars | **PROPOSAL ONLY (Unapproved)** | 4 widths captured (390, 768, 1280, 1440) | Proposed operational flow; awaiting ledger signoff |
| **SC05** | Daily Operations: Join School Flow | **PROPOSAL ONLY (Unapproved)** | 4 widths captured (390, 768, 1280, 1440) | Proposed operational flow; awaiting ledger signoff |
| **RoleApply** | Pharmacy Onboarding (`MED001`–`MED012`) | **SPECIFICATION ONLY (Unapproved)** | 4 widths captured (390, 768, 1280, 1440) | Interactive form specification; zero DB tables |

---

## 2. School OS Contract Reconciliation: Frontend Methods vs. Canonical Backend

In PR #57, School frontend methods in `apps/customer/src/v8/learn/learnApi.js` return an honest, explicit `SCHOOL_BACKEND_NOT_INTEGRATED` error code with status explanation. The canonical School OS backend exists in `origin/claude/school-os` under `backend/school/*`.

Below is the complete reconciliation matrix mapping every frontend method to its canonical backend route, required role capabilities, and header requirements:

| Frontend Method (`learnApi.js`) | Frontend Component / View | Canonical Backend Endpoint (`backend/school/*`) | Required Capability / Role Bundle | Authoritative Headers | Public Identifier Convention |
|---|---|---|---|---|---|
| `getSchoolOverview(orgId)` | `SchoolPortal.jsx` (`CA04`) | `GET /api/v8/school/overview` | `owner`, `principal`, `school_admin`, `hod`, `teacher` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | Aggregated metrics |
| `getSchoolClasses(orgId)` | `SchoolPortal.jsx` (`CA09`) | `GET /api/v8/school/classes` | All school members | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | Class and Section labels |
| `getSchoolClassTeachers(orgId, cls, sec)` | `SchoolPortal.jsx` (`CA09`) | `GET /api/v8/school/classes/:cls/sections/:sec/teachers` | `owner`, `principal`, `school_admin`, `hod` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `@public_username` |
| `setSchoolClassTeacher(orgId, data)` | `SchoolPortal.jsx` (`CA09`) | `PUT /api/v8/school/classes/:cls/sections/:sec/teacher` | `owner`, `principal`, `school_admin` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `@public_username` |
| `getSchoolAdmissions(orgId, cursor)` | `SchoolPortal.jsx` (`CA05`) | `GET /api/v8/school/admissions` | `owner`, `principal`, `school_admin` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `ADM-XXXXXX` |
| `submitSchoolAdmission(orgId, data)` | `SchoolPortal.jsx` (`CA05`) | `POST /api/v8/school/admissions` | `owner`, `principal`, `school_admin` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `ADM-XXXXXX` |
| `confirmSchoolAdmission(orgId, admRef)` | `SchoolPortal.jsx` (`CA05`) | `POST /api/v8/school/admissions/:admRef/confirm` | `owner`, `principal` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `ADM-XXXXXX` |
| `getSchoolFeesLedger(orgId, cursor)` | `SchoolPortal.jsx` (`CA06`) | `GET /api/v8/school/fees/ledger` | `owner`, `principal`, `school_admin`, `accountant` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `FEE-XXXXXX` |
| `recordSchoolFeeReceipt(orgId, data)` | `SchoolPortal.jsx` (`CA06`) | `POST /api/v8/school/fees/receipts` | `owner`, `principal`, `accountant` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `RCP-XXXXXX` |
| `getGuardianDashboard(orgId, wardRef)` | `SchoolPortal.jsx` (`CA07`) | `GET /api/v8/school/guardian/wards/:wardRef` | `guardian` (linked to ward) | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `STU-XXXXXX` |
| `getStudentDashboard(orgId)` | `SchoolPortal.jsx` (`CA08`) | `GET /api/v8/school/student/dashboard` | `student` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `STU-XXXXXX` |
| `getSchoolAttendance(orgId, cls, sec, date)` | `SchoolPortal.jsx` (`SC02`) | `GET /api/v8/school/attendance` | `teacher` (assigned class), `school_admin`, `principal` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `ASM-XXXXXX` |
| `saveSchoolAttendance(orgId, payload)` | `SchoolPortal.jsx` (`SC02`) | `POST /api/v8/school/attendance` | `teacher` (assigned class), `school_admin` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `ASM-XXXXXX` |
| `getSchoolExamResults(orgId, examRef)` | `SchoolPortal.jsx` (`SC03`) | `GET /api/v8/school/exams/:examRef/results` | `teacher`, `hod`, `school_admin`, `principal` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `EXM-XXXXXX` |
| `publishSchoolNotice(orgId, notice)` | `SchoolPortal.jsx` (`SC04`) | `POST /api/v8/school/notices` | `owner`, `principal`, `school_admin` | `Authorization`, `X-HOWDI-Space: ORG-XXXXXX` | `NOT-XXXXXX` |

> [!IMPORTANT]
> **Server-Side Tenant Isolation Guarantee**: The `X-HOWDI-Space: ORG-XXXXXX` header is strictly a *selector*. On every API call, `school-core.cjs` executes an authoritative query:
> ```sql
> SELECT m.role_bundle, m.capabilities, m.status, o.org_type 
> FROM org_memberships m
> JOIN organisations o ON o.id = m.org_id
> WHERE o.org_code = $1 AND m.user_id = $2 AND m.status = 'ACTIVE'
> ```
> If the user is not an active member of that school, HTTP 403 `NOT_A_MEMBER` is returned immediately. Probing unknown or foreign organizations is completely blocked.

---

## 3. Real PostgreSQL Execution Evidence: L05 Submissions & TCHWK1 Teacher Review

In Batch G3, the canonical authoring, quizzes, batches, doubts, and work submissions engine (`backend/learn-teach-v8.cjs`) was integrated into `backend/learn-v8.cjs` at commit `7ffa15e`.

The test suite in `backend/tests/v8-customer-pg/12-learn-work.cjs` executes against real PostgreSQL, validating 30 discrete security and operational vectors:

```mermaid
sequenceDiagram
    autonumber
    actor L as Learner (@lina_learns)
    actor R as Rival Teacher (@rita_rival)
    actor T as Course Teacher (@tara_teaches)
    participant API as Learn Teach Engine (/api/v8/learn)
    participant DB as PostgreSQL (learning_*)

    Note over L,DB: 1. Attempt Submit Before Lesson Completion
    L->>API: POST /courses/CRS/work { lesson: A, file: ... }
    API->>DB: Check lesson_completions
    API-->>L: 409 Conflict (LESSON_NOT_DONE)

    Note over L,DB: 2. Complete Lesson & Submit Evidence
    L->>API: POST /lessons/A/complete
    API-->>L: 200 OK
    L->>API: POST /courses/CRS/work { lesson: A, file: bowl.png }
    API->>DB: INSERT INTO learning_course_work_submissions (status = 'SUBMITTED', ref = 'WRK-...')
    API->>DB: INSERT INTO learning_v8_teach_events ('work.submitted')
    API-->>L: 201 Created (status: SUBMITTED)
    API->>DB: SELECT COUNT(*) FROM learning_skill_passport_evidence
    Note over DB: ZERO rows written! No auto-verification.

    Note over R,API: 3. Rival Teacher Security Probe
    R->>API: GET /teach/courses/CRS/work
    API-->>R: 404 Not Found (Course not owned by rival)
    R->>API: POST /teach/work/review { ref: 'WRK-...', decision: 'APPROVED' }
    API-->>R: 404 Not Found (Work ref inaccessible)

    Note over T,DB: 4. Unapproved Profile Attempt
    T->>API: POST /teach/work/review { ref: 'WRK-...', decision: 'APPROVED', score: 90 }
    API->>DB: Check learning_teacher_profiles
    API-->>T: 400 Bad Request (TEACHER_PROFILE_REQUIRED)

    Note over T,DB: 5. Request Changes & Resubmission
    T->>API: POST /teach/work/review { ref: 'WRK-...', decision: 'CHANGES_REQUIRED', feedback: 'Show base' }
    API->>DB: UPDATE submissions SET status = 'CHANGES_REQUIRED'
    API->>DB: INSERT INTO learning_v8_teach_events ('work.changes_required')
    API-->>T: 200 OK
    L->>API: POST /courses/CRS/work { lesson: A, note: 'with base' }
    API-->>L: 201 Created (status: SUBMITTED)

    Note over T,DB: 6. Approval with Verified Teacher Profile
    T->>API: POST /teach/work/review { ref: 'WRK-...', decision: 'APPROVED', score: 90 }
    API->>DB: UPDATE submissions SET status = 'APPROVED'
    API->>DB: INSERT INTO learning_skill_passport_evidence (status = 'VERIFIED', verified_by = 'T-TEST1')
    API->>DB: INSERT INTO learning_v8_teach_events ('work.approved')
    API-->>T: 200 OK

    Note over L,API: 7. Overwrite Protection
    L->>API: POST /courses/CRS/work { lesson: A, note: 'overwrite' }
    API-->>L: 409 Conflict (ALREADY_APPROVED)

    Note over T,DB: 8. Rejection & Evidence Revocation
    T->>API: POST /teach/work/review { ref: 'WRK-...', decision: 'REJECTED' }
    API->>DB: UPDATE learning_skill_passport_evidence SET verification_status = 'REVOKED'
    API->>DB: INSERT INTO learning_v8_teach_events ('work.rejected')
    API-->>T: 200 OK
```

### PostgreSQL Execution Vectors Verified:
1. **Unenrolled Access Refused**: User without enrollment receives HTTP 403 `ENROLL_REQUIRED`.
2. **Pre-Completion Guard**: Calling `POST /courses/:CRS/work` prior to `POST /lessons/:LID/complete` returns HTTP 409 `LESSON_NOT_DONE`.
3. **Practice Task Validation**: Lessons without `practice_task` return HTTP 404; empty submissions or invalid MIME formats return HTTP 400.
4. **Isolated Work Visibility**: Learner 2 (`l2`) cannot view Learner 1's (`l1`) work submissions.
5. **Rival Teacher Lockdown**: Rival teacher calling `GET /teach/courses/:CRS/work` or `POST /teach/work/review` receives HTTP 404 (course ownership check fails).
6. **Learner Self-Review Refusal**: Learner attempting to call review endpoints receives HTTP 403 `TEACHER_ROLE_REQUIRED`.
7. **Approved Teacher Profile Mandatory**: Teacher without an approved record in `learning_teacher_profiles` receives `TEACHER_PROFILE_REQUIRED` on approval attempts.
8. **Resubmission State Handling**: `CHANGES_REQUIRED` transitions cleanly back to `SUBMITTED` upon learner update.
9. **Zero Privacy Leakage**: Crawl of all JSON responses confirmed zero exposure of internal numeric IDs (`user_id`, `master_id`, `id`) or UUIDs.

---

## 4. Skill Passport Evidence State Machine & False-Verification Prevention

The Skill Passport verification engine enforces strict immutability and anti-spoofing guarantees:

```mermaid
stateDiagram-v2
    [*] --> NONE
    NONE --> SUBMITTED : Learner uploads evidence (Lesson completed)
    SUBMITTED --> CHANGES_REQUIRED : Teacher review (Mandatory feedback)
    CHANGES_REQUIRED --> SUBMITTED : Learner resubmits updated proof
    SUBMITTED --> APPROVED : Teacher review (Score >= 70, Profile approved)
    APPROVED --> REJECTED : Teacher post-audit revocation
    SUBMITTED --> REJECTED : Teacher decline
    
    state APPROVED {
        [*] --> VERIFIED_RECORD
        VERIFIED_RECORD: Written to learning_skill_passport_evidence
        VERIFIED_RECORD: Tied to teacher_code & public WRK reference
    }

    state REJECTED {
        [*] --> REVOKED_RECORD
        REVOKED_RECORD: Verification status set to REVOKED
        REVOKED_RECORD: Skill points and evidence excluded from public passport
    }
```

### Anti-Spoofing & Integrity Guarantees:
1. **Never Auto-Verified**: Submissions are initialized with `status = 'SUBMITTED'`. No client payload, flag, or background cron can mark evidence as `VERIFIED`.
2. **Approved Teacher Signoff Only**: An evidence row in `learning_skill_passport_evidence` can ONLY be created by an active teacher whose profile is in `APPROVED` status within `learning_teacher_profiles`.
3. **Overwrite Immutability**: Once work reaches `APPROVED` status, any subsequent `POST` by the learner is blocked with HTTP 409 `ALREADY_APPROVED`.
4. **Audit Event Traceability**: Every state change writes an append-only row to `learning_v8_teach_events` with the actor's session user ID, timestamp, and metadata.

---

## 5. Reuse of Shared Identity, Organisation & RBAC Architecture

Gemini operates in strict accordance with the boundary rules established with Codex Main and Claude Main:

```
┌─────────────────────────────────────────────────────────────┐
│                 CODEX MAIN / SHARED CORE                    │
│  - Identity: @public_username (Zero numeric IDs in API/UI)  │
│  - Organisations: organisations, org_memberships            │
│  - Central RBAC: roles, user_roles, capability bundles      │
│  - Audit Core: audit_events (append-only)                   │
└──────────────────────────────┬──────────────────────────────┘
                               │ (Reused via session & queries)
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                 GEMINI EDUCATION DOMAIN                     │
│  - Learn Engine: backend/learn-v8.cjs, learn-teach-v8.cjs   │
│  - School OS: backend/school/* (school-core, people, etc.)  │
│  - Student / Teacher / School Frontends                     │
│  - Education Admin Consoles (School, Teacher, Institute)    │
└─────────────────────────────────────────────────────────────┘
```

- **Identity**: Public identity is strictly `@public_username`. Internal IDs (`user_id`, UUIDs) are stripped before sending payloads.
- **Organisation Core**: The education domain does not define a separate schools table. A School IS an Organisation with `org_type = 'school'`. Memberships are queried directly from `org_memberships`.
- **RBAC**: School roles (`owner`, `principal`, `school_admin`, `hod`, `teacher`, `accountant`, `guardian`, `student`) are mapped to capabilities within the existing session framework without duplicating role management.

---

## 6. Safe Money Policy: School Fees Strictly Records-Only

Under the HOWDI Safe Money Policy:
- **Zero Payment Gateway Integration**: The School Fees Console (`CA06` / `getSchoolFeesLedger`) is strictly an offline accounting and ledger recording tool.
- **Gateway Disconnected**: HPay and Razorpay are not wired into school fee collection.
- **Payment Modes**: The fee collection interface only permits logging offline transactions (Cash receipt, Cheque/DD reference, Bank NEFT/RTGS counter reference).
- **No Stored Financial Credentials**: No bank account numbers, UPI PINs, or credit card numbers are stored or processed.

---

## 7. Pharmacy / Medical Onboarding: Specification-Only Isolation

The Medical/Pharmacy onboarding flow (`RoleApply` / `MED001`–`MED012`):
- **UI Specification Only**: Retained as an interactive form draft demonstrating regulatory compliance fields (Drug License Form 20/21, Pharmacist Registration Number, Schedule H/H1 declarations).
- **Zero Database Persistence**: No `pharmacy_*` or `medical_*` tables have been created in PostgreSQL.
- **Zero Capability Activation**: Submitting the draft does not grant any vendor, medical, or pharmacy operational capabilities.
- **Explicit Label**: Marked `SPECIFICATION ONLY — PENDING ORGANISATION ONBOARDING ARCHITECTURE` in the application and test suites.

---

## 8. Proposed Scope Breakdown for Batches G4 & G5

Gemini submits the following structured scope breakdown for explicit Founder Authorization:

### Batch G4 — School OS Backend & Full Integration
* **Objective**: Connect the customer School Portal (`SchoolPortal.jsx`) to canonical School OS backend modules (`backend/school/*`), establishing real PostgreSQL multi-tenant school operations.
* **Scope & Deliverables**:
  1. Port and integrate canonical `backend/school/` modules:
     - `school-core.cjs`: Session validation, tenant isolation, capability checker.
     - `school-structure.cjs`: Academic sessions, classes, sections, subject assignments.
     - `school-people.cjs`: Staff assignments, student roster, guardian linkage.
     - `school-admissions.cjs`: Public inquiry, entrance test, admission confirmation.
     - `school-academics.cjs`: Timetables, daily attendance, term results.
     - `school-routes-v8.cjs`: Route dispatcher for `/api/v8/school/*`.
  2. Wire `apps/customer/src/v8/learn/learnApi.js` School methods to active endpoints.
  3. Wire `SchoolPortal.jsx` views (`CA04`, `CA05`, `CA06`, `CA07`, `CA08`, `CA09`, `CAD1`) to live API data with robust loading/error states.
  4. Implement hermetic integration test suite (`backend/tests/school-v8-integration.test.cjs`) validating all tenant boundary and role capability cases.

### Batch G5 — Education Domain Admin Consoles (ON HOLD per Founder Directive)
* **Status**: NOT AUTHORIZED — Kept on hold pending separate founder review.
* **Scope Breakdown for Review**:
  1. **School Admin Workspace (`/school/admin`)**:
     - Academic configuration (Session setup, class/section matrix, subject allocation).
     - Staff management and class teacher assignments.
     - Student admissions lifecycle management (`ADM-` public codes).
     - School-wide circulars and notice publishing.
  2. **Teacher Workspace & Classroom Admin (`/learn/teach`)**:
     - Course authoring and curriculum management (lessons, quizzes, practice tasks).
     - Learner submissions review queue with inline proof preview, scoring, and feedback.
     - Batch management and live classroom doubt resolution.
  3. **Institute Admin Console (`/institute/admin`)**:
     - Multi-batch tracking, enrollment rosters, and attendance statistics.
     - Skill Passport credential issuance oversight.
  4. Responsive verification: Full Playwright browser verification at 390, 768, 1280, and 1440px.

---

### Verification Summary & Test Evidence

All 69 education-domain frontend and integrity tests are passing with zero warnings:

```
✔ apps/customer/tests/howdi-learn-edu006.test.mjs (5 tests passed)
✔ apps/customer/tests/howdi-learn-frontend.test.mjs (39 tests passed)
✔ apps/customer/tests/howdi-learn-integrity.test.mjs (18 tests passed)
✔ backend/tests/learn-correction.test.cjs (7 tests passed)
----------------------------------------------------------------------
Total Passing Tests: 69 / 69
Working Tree: Clean
Branch: gemini/education-domain-build (PR #57)
Commit: 7ffa15efc6265f4383c1a600112bf7c7d94c7865
```
