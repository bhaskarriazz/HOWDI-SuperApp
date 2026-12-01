# HOWDI School OS — launch-readiness pack

Written for the people who will decide whether a school pilot can start: the founder, a tester, and whoever reviews security.
Everything here is **Claude-reported, not independently verified**. Status as of 2026-10-20, branch `claude/school-os`
(draft PR #7, not merged). Nothing is deployed; the deployment freeze and the payment freeze are unchanged.

---

## 1. Feature matrix

| Feature | Status | Where it lives | Proof |
|---|---|---|---|
| School as an isolated organisation (tenant), membership, roles, capabilities | **Built** | `backend/org/*` (Slice 0, unchanged), migrations 0001–0003 | Org suite 71 pass |
| Academic year (one active), classes, sections, subjects, class/subject teachers | **Built** | `backend/school/school-structure.cjs`; CA09 | School S1 |
| Staff list import → validate → fix/skip → one-time invitation codes | **Built** | `school-people.cjs`; SC01 | S2.7, E2E P1–P2 |
| Student roster import with guardian details (contact hashed, never stored) | **Built** | same; SC01 | S2.1–S2.2, S2.8 |
| Guardian-first activation (school cannot activate a child alone) | **Built, server-enforced** | `claimInvite` | S2.4, E2E 7/7b |
| Consent per scope, append-only, withdrawable | **Built** | `setConsent`, `howdi_school_consents` | S2.5, E2E 10 |
| Attendance per class/date/period, corrections not duplicates, own classes only | **Built** | `school-academics.cjs`; SC02 | S3, E2E UI |
| Homework (own classes only) | **Built** | same; shown on CA07/CA08 | S3.4 |
| Notices (draft by teachers, publish by management; school/section/staff/guardians) | **Built** | same; SC04 | S3.5 |
| Results: enter → submit → HOD review → principal approve → publish; three different people; versioned corrections | **Built, server-enforced** | same; SC03 | S4, E2E 4–6 |
| Fees as records only (issued / paid offline / waived) | **Built — records only** | same; CA06 | S5.1–S5.2 |
| Student portal (own day: subjects, homework, attendance, published results, notices) | **Built** | `/me/today`; CA08 | S5.3–S5.4 |
| Guardian portal (own child, filtered by consent) | **Built** | `/me/children`; CA07 | S5.5–S5.6, E2E 3/10 |
| Console (counts, not lists — same screen for 100 or 1000 students) | **Built** | `/overview`; CA04, CAD1 | S1.5 |
| Join with a code (staff, guardian with consent choice, student) | **Built** | SC05 | E2E P2, 7, 8, 9 |
| Admissions recorded by the office → review → decision → enrol (creates the roster record + guardian code) | **Built** | `school-admissions.cjs`; CA05 | S7 |
| Public "apply from a link" page | **Not built** — CA05 says so | — | — |
| Timetable with periods and times | **Not built** — subjects listed, no times invented | — | — |
| Online fee collection, payouts, refunds | **Blocked** (payment gateway not integrated) | — | — |
| SMS delivery of codes | **Blocked** (live SMS) — in-app or printed codes | — | — |
| Live classes / recording | **Blocked** (API-LIVE-MEDIA-001; minors' consent) | — | — |
| Custom school domain | **Blocked** (ORG-003 / NG51) | — | — |
| School staff view of its audit trail | **EDU001 navigation source implemented and synthetic verified; authenticated PostgreSQL and hosted acceptance pending** | EDU001 → existing ORG017 with the selected School space; `/api/v8/org/audit` remains gated by server-side `audit.view` | Draft PR #177 source `2427d7f193f74a71b138fbe181086399a99024b8`; readiness update `e54749d9e5306476ce508385c2c045abbda63311`; synthetic browser fixture; authenticated acceptance pending |
| School staff reports entry | **EDU001 navigation source implemented and synthetic verified; authenticated PostgreSQL and hosted acceptance pending** | EDU001 → existing INS008; attendance, marks and fees use existing School report APIs and server permissions; fees are records-only | Draft PR #178 at `6ff630b945cf877aa2e767a01ec40193c5d2fc1b`; synthetic browser fixture; authenticated acceptance pending |
| Public "apply as a school" route | **Not built** — provisioning script until then (DS-18) | `backend/scripts/school-provision.cjs` | E2E P0 |

## 2. API register

45 routes under `/api/v8/school`, contract v1.0 in `docs/school/API-CONTRACT.md`. All answer `503 ORG_NOT_READY` until an
organisation database is configured and migrated; a school can be activated only where `HOWDI_ORG_ACTIVE_KINDS=school`.
The organisation lifecycle (`/api/admin/v1/org/*`, contract 1.1) is unchanged.

## 3. Test evidence

| Suite | What it proves | Result | How to run |
|---|---|---|---|
| `backend/tests/org-pg` (Slice 0) | organisation core unchanged: migrations, privileges, isolation, forged input, audit chain, admin API | 71 pass / 5 skipped* | `. /tmp/howdi-school-rt/env.sh && node backend/tests/org-pg/run.cjs` |
| `backend/tests/school-pg` | every school rule above, on a real PostgreSQL 16 | 42 / 42 | `node backend/tests/school-pg/run.cjs` |
| `backend/tests/school-pg/e2e/run.mjs` | the twelve adversarial scenarios + screens, real app → real server → real database, nothing mocked | 33 / 33 | see file header |
| `apps/customer/tests/zen/school-ui.mjs` | every school screen at 390 / 768 / 1280 / 1440 with the API mocked to the contract | 106 / 106 per width | see file header |

\* the five skips are Slice 0's CI-workflow tests; that workflow is not adopted in this repository yet.

Disposable database: `backend/tests/school-pg/harness/pg-up.sh` (own roles, `*_preview` name, migrations applied), `down.sh` to remove.
Screenshots: `docs/school/evidence/` (mocked, four widths) and `docs/school/evidence/e2e/` (real server).

## 4. What the real-chain pass found (and fixed)

1. Organisation and school responses carried **no CORS headers**; a browser blocked every answer. Fixed at the dispatch point.
2. **Admission numbers** were written into the audit trail; now an opaque per-school reference (DS-19).
3. A **first-frame crash** on screens whose data call switches on after render; `useAsk` now reports loading.

## 5. Decisions taken under delegation

`docs/school/DECISIONS.md`, DS-01 … DS-19 — each with what would change if the founder rules otherwise.

## 6. Open items — the founder's

| # | Item | Blocks |
|---|---|---|
| F1 | **Counsel review** of guardian consent, minors' data and retention under the DPDP Act | any real student |
| F2 | **Visual approval** of SC01 students/import, SC02 attendance, SC03 results, SC04 notices, SC05 join (labelled NEW PROPOSAL) | calling the screens approved |
| F3 | **Pilot school** — one invited school, fictional data until F1 | pilot |
| F4 | **Second reviewer** for the isolation layer (someone other than the builder) | security sign-off |
| F5 | **Hosting** (AWS, per the handoff) — nothing purchased, nothing spent | any deployment |
| F6 | Payment gateway — fees stay records-only until then | fee collection |
| F7 | Baseline CI: the `Deno` workflow is red on `main` (root `package.json` lists workspaces that do not exist) — fix proposed on PR #3 | green CI |

## 7. Go-live checklist for a pilot (not a go-live for production)

- [ ] F1 counsel sign-off in writing
- [ ] F2 the five new screens approved in the Visual Approval Ledger, or redrawn and re-verified
- [ ] F4 second reviewer has run `org-pg`, `school-pg` and the E2E on their own machine and signed the results
- [ ] A separate pilot environment and database (`*_preview` naming kept), no production data copied in
- [ ] `HOWDI_ORG_DATABASE_URL` points at a restricted login (not owner, not SUPERUSER, not BYPASSRLS) — the readiness check refuses otherwise
- [ ] `HOWDI_ORG_ACTIVE_KINDS=school` set only in that environment
- [ ] Backups with a tested restore; secrets in a secret manager
- [ ] The school provisioned with `school-provision.cjs`, its Correspondent's code handed over in person
- [ ] Printed one-time codes for staff and guardians (live SMS is blocked)
- [ ] An incident and support contact named on both sides
- [ ] Fees remain records-only; the Preview label stays on every money surface
