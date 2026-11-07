# HOWDI customer frontend — feature coverage matrix (Work · Move · Learn · School · Organisation · onboarding)

Owner: Claude Code. Date: 7 Nov 2026. Basis tree: `86a17a74602c4031899db81f5e75bdcca18f5ff4` (integration baseline; identical customer tree on `4c19d4e`). Read-only audit; no product file changed. Evidence labels: **SRC** = source inspection; **UNIT** = `node --test` run today; **BROWSER-MOCK** = Playwright against the built app with every API answered synthetically (no backend, no account); **PG** = backend PostgreSQL suite (not run today); **NONE** = no evidence found.

## 0. Headline
1. Every founder-approved Zen V2 frame in Work, Move, Learn, School and Organisation is **registered and rendering** (Atlas reconciliation 21 Oct; confirmed today: `ZenWork` registers W01–W12, WP01, T01–T04; `ZenMove` M01–M12; `ZenLearn` L01–L09, CAHUB, CA01–CA09, CAD1, SC01–SC05 plus SchoolMore). There is **no approved screen left to build** in these pillars; what remains is PARTIAL/PREVIEW function, verification, and journeys.
2. What stops the remaining PARTIAL/PREVIEW rows is almost always a **backend contract that does not exist** (Send items, payouts, learning path, Earn, live class, teaching tools, org setup CFG) or a **founder decision** (certificate discovery OCT22-11, public certificate verification DEMO-F1, Work lifecycle Batch 27 HELD). None can be closed by frontend work alone without fabricating responses, which is prohibited.
3. The honest frontend work available now is **verification**: screen-specific browser evidence at 390/768/1280/1440 for the IMPLEMENTED-UNVERIFIED rows, journey tests, and defect fixes in files I am allowed to touch. Baseline today: Zen/Move/Learn/Work unit suites 50/50 (UNIT).
4. **No customer frontend file is currently recorded as Claude Code-owned.** Prior Claude Code scope is backend/school-video, docs, and the Q-010-R2 security patches. Section 6 is the reservation proposal; nothing in it is edited yet.

## 1. Work (Zen `v8/zen/work/`)
| Screen | Title | Status (inventory) | Component | Live API binding (SRC) | Backend route exists (SRC `works-v8.cjs`) | Evidence today | Gap / blocker |
|---|---|---|---|---|---|---|---|
| W01 | Work home / bookings / saved | TEST-REF | ZenWork.jsx + work-shared.jsx | `/api/v8/works/services`, `/workers`, `/bookings`, `/saved` | yes | UNIT (zen-work.logic 50-suite), BROWSER-MOCK suite exists | verify at 4 widths |
| W03 | Worker profile / book | TEST-REF | ZenWorkBook.jsx (api×10, preview×5) | `/workers/:ref`, `/slots`, `/bookings/quote`, `/bookings` | yes | UNIT (zen-work-draft: WRK-DRAFT-001 fixed at `2c22afd`, in baseline) | call/chat rows marked Preview |
| W09 | Become a worker | TEST-REF | ZenWorkWorker.jsx (api×11) | `/api/v8/works/worker` (onboarding) | yes (`works-v8-onboarding.cjs`) | SRC only | needs BROWSER-MOCK onboarding test; Khammam area hint lives in backend validation |
| W10 | Worker desk | TEST-REF | ZenWorkWorker.jsx | `/worker/me`, `/worker/jobs`, `/worker/hours`, `/worker/status` | yes | SRC only | needs browser evidence |
| W12 | Earnings | BLOCKED-APPROVAL | ZenWorkWorker.jsx | `/worker/earnings`, `/worker/payouts` | yes | — | money: not activatable |
| W02, W04–W08, W11, WP01, T01–T04, R10 | lifecycle | **HELD (Batch 27)** | ZenWorkRequest/Teach/states | — | — | — | do not touch; R09→W04 awaits OCT22-12 |
| TA01 | Teacher application | TEST-REF | ZenWorkApply.jsx (api×3) | `/api/v8/roles/teacher/application`, `/api/v8/learn/teach` | yes | BROWSER-MOCK covered in zen-work.browser | — |

## 2. Move (Zen `v8/zen/move/`)
| Screen | Title | Status | Component | API (SRC) | Route exists (`rides-v8.cjs`) | Evidence | Gap / blocker |
|---|---|---|---|---|---|---|---|
| M01–M03, M05, M06, M09, M10 | ride home, quote, request, cancel, history, partner apply | TEST-REF | RiderScreens/TripScreens/PartnerScreens via moveCore | `/api/v8/rides`, `/quote`, `/bookings`, `/history`, `/application`, `/zone`, `/config` | yes | UNIT (move-* 5 suites) | needs 4-width browser evidence; MOVE-NOTE-01: customer must hold a @handle (409 `NEED_HANDLE`) |
| M04 | On your trip | IMPL-UNVERIFIED | TripScreens.jsx (preview×2) | `/api/v8/rides/:code` | yes | NONE screen-specific | live route guidance = Preview by design (DEP-067) |
| M07 | Send items | PREVIEW-ONLY | RiderScreens.jsx | none | **no `/send` route** | — | backend missing (DEP-067) |
| M08 | Rides & Send items hub | NOT BUILT (unavailable frame) | — | — | — | — | honest unavailable state |
| M11 | Driver trip | IMPL-UNVERIFIED | PartnerTrip.jsx | `/rides/:code/start` etc. | yes | UNIT (driverEarnings) | call rider = Preview; needs browser evidence |
| M12 | Driver earnings | PARTIAL | PartnerTrip.jsx (`ZPreviewBanner` payouts) | derived from completed rides (`driverEarnings.mjs`) | **no payouts route** | UNIT move-driver-earnings | payouts = money, blocked |

## 3. Learn (Zen `v8/zen/learn/`)
| Screen | Title | Status | Component | API (SRC) | Route exists (`learn-v8.cjs`) | Evidence | Gap / blocker |
|---|---|---|---|---|---|---|---|
| L01, L03, L04, L05 | my learning, lesson player, course, quiz | TEST-REF | LearnScreens.jsx (api×14) | `/learn/me`, `/courses/*`, `/lessons/*`, `/quizzes/*/attempt`, `/doubts` | yes | UNIT (howdi-learn-* 6 suites), BROWSER-MOCK (zen-learn-l03) | — |
| L02 | Find my learning path | PREVIEW-ONLY | LearnScreens.jsx "Sample" | none | no | — | DEP-020/042/071 backend |
| L06 | Skill Passport | PARTIAL | LearnScreens.jsx + passport.mjs | `/learn/me`, `/learn/certificates` | yes | UNIT zen-learn-passport, zen-verified-skills | discovery/sharing waits OCT22-11 (founder) |
| L07 | Ready to sell? (Earn) | PREVIEW-ONLY | LearnScreens.jsx | none | no | — | backend missing |
| L08 | Certificate | PARTIAL | LearnScreens.jsx | `/learn/certificates/:code` (owner-only) | yes | SRC | DEMO-F1 public verification = founder decision |
| L09 | Live class | PREVIEW-ONLY | CampusScreens.jsx (preview×3) | none | no | — | backend missing |
| R11 | Lesson download | PARTIAL | states.jsx (zr kit) | `/learn/lessons/:code` | yes | BROWSER-MOCK suite (zen-states) | offline storage is device-local Preview by design |
| R12 | Course complete | TEST-REF | states.jsx | — | — | BROWSER-MOCK | — |

## 4. School (Zen `v8/zen/learn/School*.jsx`, backend `school-routes-v8.cjs`, 63 routes)
| Screen set | Status | Component | API | Evidence | Gap |
|---|---|---|---|---|---|
| CAHUB, CA01, CA02, CA04–CA09, SC01–SC05 | TEST-REF (19 rows) | SchoolScreens/SchoolTools/SchoolShared (`schoolApi.js`) | `/api/v8/school/*`, invites `preview/contact-code/claim` | PG school-pg 53/53 (6 Nov, Q-014B evidence), no screen-specific browser test | add BROWSER-MOCK per screen |
| CA03 Teaching tools | PARTIAL | SchoolScreens.jsx | none listed | SRC | DEP-062 |
| EDU018, INS003, INS008, STU007 | IMPL-UNVERIFIED | SchoolMore.jsx | `/school/report-card`, `/timetable`, `/reports/:kind`, `/notes` | SRC | needs browser evidence |
| SCX00 "More school screens" | PREVIEW-ONLY | SchoolMore.jsx | — | — | backend not built |
| ENR001–ENR018, EDU001/020, INS005/006, TCH-002/008/014 | NOT BUILT (unavailable frames; 15 rows) | — | — | — | Batch 4; DEP-062/050/021 |
| School Video (Q-014B) | review-only | not mounted (D6) | `/api/v8/school/video/*` | PG 58/58 | media auth + mount decisions pending |

## 5. Organisation (Zen `home/extra/org.jsx`, `orgSetup.jsx`, `roles/ZenBiz*.jsx`; backend `org-routes-v8.cjs` + 27 org modules)
| Screen set | Status | Component | API | Evidence | Gap |
|---|---|---|---|---|---|
| Org-Admin/Employee/HR/POS/Sales/Store/Grocery/Hospitality (≈110 rows) | 78 IMPL-UNVERIFIED, 71 TEST-REF (module-level org-pg only) | org.jsx (api×4), ZenBizA (api×5), ZenBizB (api×0) | `/api/v8/org/*` | PG org-pg 213 (6 Nov) — module-level, not screen-specific | screen-specific tests (Batch 5) |
| CFG001–CFG010 Org setup | NOT BUILT (screen only) | orgSetup.jsx (**api×0**) | none | SRC | DEP-032 backend |
| Guest booking (HOT proposal) | proposal | guestBooking.jsx | `/api/v8/org/guest/*` | SRC | awaiting visual acceptance |
| Org-Website / Pharmacy | BLOCKED-APPROVAL | — | — | — | publishing / pharmacy holds |

## 6. Onboarding interfaces (item 4 of the assignment)
| Role | Screen(s) | Status | Component | API | Note |
|---|---|---|---|---|---|
| Worker | W09 | TEST-REF | ZenWorkWorker.jsx | `/api/v8/works/worker` | legacy `v8/works/BecomeWorker.jsx` also exists (Khammam city hint) — dual path to reconcile |
| Vendor | BZ02 Business OS "Apply to sell" | TEST-REF | roles/ZenBizA.jsx | `/api/v8/vendor` gate | DEMO-F2: VENDOR role stays PENDING after approval — founder to confirm |
| Rider/driver | M09/M10 | TEST-REF | PartnerScreens.jsx (api via moveCore) | `/api/v8/rides/application` | requires @handle first |
| Student / guardian | SC claim via invite | TEST-REF | SchoolTools.jsx | `/api/v8/school/invites/*` | — |
| Teacher | TA01 | TEST-REF | ZenWorkApply.jsx | `/api/v8/roles/teacher/application` | — |
| Organisation | CFG001–010 | NOT BUILT | orgSetup.jsx | none | DEP-032 |
| Journeys (worker/driver/teacher/org/vendor) | PARTIAL (inventory JOURNEY-*) | — | — | no end-to-end browser journey tests exist for these roles (only signup/kisan/org-register browser scripts) |

## 7. Khammam beta
No document in the tree defines "Khammam beta journeys"; the only occurrences are a backend validation hint (`works-v8.cjs:357`) and legacy V8 Works forms. Treating the JOURNEY-WORKER / DRIVER / TEACHER / ORG rows as the beta journeys until the founder names them.

## 8. Reservation proposal (nothing edited yet)
Files I propose to take, none of which is App.jsx, ZenKit.jsx, or a CW2 FE-3 file (`v8/connect/*`, `v8/move/V8Move.jsx`, `v8/works/Rides.jsx`):
- **Tests only (additive, no product change):** `apps/customer/tests/zen-move.browser.mjs` (new), `apps/customer/tests/zen-school.browser.mjs` (new), `apps/customer/tests/zen-onboarding-journeys.browser.mjs` (new), extensions to `zen-work.browser.mjs`.
- **Product files, bounded fixes only:** `v8/zen/move/{RiderScreens,TripScreens,PartnerTrip,PartnerScreens,moveCore,states}.jsx`, `v8/zen/learn/{LearnScreens,CampusScreens,SchoolScreens,SchoolMore,SchoolTools,states}.jsx`, `v8/zen/work/{ZenWorkWorker,ZenWorkBook,work-shared}.jsx` (not the HELD lifecycle files), `v8/zen/home/extra/orgSetup.jsx` (only once DEP-032 exists).
- **Push target to confirm:** HOWDI-SuperApp branch `claude/q012-fe-verify-20261107` (base `86a17a7`), or the HOWDISHOP branch named in my session configuration.

## 9. What I will do without further approval (verification, no product edits)
Run the existing BROWSER-MOCK suites against today's build at 390/768/1280/1440 with screenshots: `zen-work.browser.mjs`, `zen-states.browser.mjs` (R01–R12 incl. Move/Learn entry points), `zen-learn-l03.browser.mjs`, `howdi-learn-v8.browser.mjs`; record pass/fail per width; attach as evidence for the IMPL-UNVERIFIED Move/Learn rows they touch.

## 10. Verification run — 7 Nov 2026, build of `86a17a7` (customer tree identical on `4c19d4e`)
Environment: Node 22.23.4, Vite 8, Playwright/Chromium pre-installed in the review container; every API answered synthetically by the suites themselves (no backend, no database, no real account). Logs and screenshots: `docs/review/q012-fe-verify/evidence/`.

| Check | Result | Evidence | Reading |
|---|---|---|---|
| `vite build` | PASS (exit 0) | `customer-build.log` | compiles; chunk-size warnings only |
| Customer unit set (`node --test tests/*.test.mjs src/*.test.mjs src/components/*.test.mjs`) | 357 tests: **351 pass, 3 fail, 3 skipped** | `customer-unit.log` | the 3 failures are all `howdi-search-contract.test.mjs` (K5B global search sends `type`, contract expects `types`): **pre-existing on the baseline, not in Work/Move/Learn/School/Org**; owner of Global Search to confirm — recorded as SEARCH-CONTRACT-01 |
| Zen Work booking flow `zen-work.browser.mjs` (W01→W02→W03→request sheet→POST `/api/v8/works/bookings`→W04, idempotent retry, slot-taken recovery, signed-out, R09 cancel, R10 no-show, WBK resolver, TA01 teacher application) | **54/54 PASS at 390, 768, 1280, 1440** | `zen-work.browser.log`, `shots-work/*.png` (W03S, W04-new at four widths; R09, R10, TA01 at 390) | BROWSER-MOCK evidence for W01/W03/W04/TA01 and the R09/R10 states; these rows move from TEST-REF to "browser-verified against mocked API". Not a visual comparison against the approved frames (none exists in the repo). |
| Learn home `howdi-learn-v8.browser.mjs` (L01/L04 retargeted) | 24/36: **12 FAIL = 3 assertions × 4 widths** | `howdi-learn-v8.browser.log` | all three are the suite's own documented standing assertions (`LEGACY-LEARN-V8-01/02/03`: first-name title, KPI row, Join-class button) that the approved Zen V2 L01 intentionally lacks; the suite header says they stay failing by design. Not a regression; founder/owner decision whether to retire them. |
| Zen state screens `zen-states.browser.mjs` (R01–R08, R11, R12 incl. Move M03/M05/M06 and Learn L03 entry points) | 44/44 PASS at 390, 768 and 1280; 1440 (44/44 each; 176/176 in all) | `zen-states-{390,768,1280,1440}.log` | BROWSER-MOCK evidence for R01–R08, R11, R12 and their entry points from Shop (SH06), Move (M03/M05/M06) and Learn (L03); R11 Lesson download and the Move state rows move to "browser-verified against mocked API" |
| Zen Learn L03 `zen-learn-l03.browser.mjs` | 11/11 PASS at 390, 768, 1280 and 1440 (44/44 in all) | `zen-learn-l03-{390,768,1280,1440}.log` | BROWSER-MOCK evidence for the L03 lesson-player regression (L1–L10). A single process running all four widths closed its browser mid-run twice (also after the serial change), so each width is run in its own process; that is a harness robustness note, not a product failure |

Note on the first attempt: running four Chromium suites concurrently in the container closed two browsers mid-run ("Target page, context or browser has been closed"); the suites were re-run serially. Concurrency, not product code.

## 11. Defects and decisions surfaced by this audit (no fix applied)
| ID | Where | Finding | Owner / decision |
|---|---|---|---|
| SEARCH-CONTRACT-01 | `globalSearchK5B*.js` vs `tests/howdi-search-contract.test.mjs` | query param `type` vs contract `types`; 3 unit failures on baseline | Global Search owner (not in this assignment's modules) |
| LEGACY-LEARN-V8-01..03 | `tests/howdi-learn-v8.browser.mjs` | 12 standing failures by design against approved L01 | founder: retire the legacy assertions or restore the legacy elements (would change an approved frame) |
| MOVE-NOTE-01 | Move journeys | customer without @handle gets 409 `NEED_HANDLE` on every Rides call | journey tests must set a handle first; product copy should say so (not yet verified in UI) |
| DEMO-F1 / OCT22-11 | L08 / L06 | public certificate verification and passport discovery | founder decisions pending |
| DEP-032 | CFG001–010 | org setup screens have no backend | Codex Main / backend |
| WORK-DUAL-01 | `v8/works/BecomeWorker.jsx` (legacy) and `v8/zen/work/ZenWorkWorker.jsx` (Zen W09) | two worker-onboarding forms exist; Zen routing default-denies to W09 but the legacy file is still shipped | confirm legacy file is dead code before removal (reservation needed) |

## 12. Batch 2 (7 Nov 2026, test-only) — journey verification added
| Suite (new, mocked API) | 390 | 768 | 1280 | 1440 | Rows it moves to "browser-verified against mocked API" |
|---|---|---|---|---|---|
| `zen-worker-journey.browser.mjs` | 30/30 | 30/30 | 30/30 | 30/30 | W09, W10 (W12 honesty only; money blocked) · JOURNEY-WORKER onboarding half |
| `zen-move-journey.browser.mjs` | 36/36 | 36/36 | 36/36 | 36/36 | M01, M02 (quote only), M07, M08, M09, M10, M12 · MOVE-NOTE-01 `NEED_HANDLE` asserted · JOURNEY-DRIVER onboarding half |
| `zen-school-journey.browser.mjs` | 74/74 | 74/74 | 78/78 | 78/78 | CA01, CA03, CA04, CA05, CA06, CA07, CA08, CA09, CAD1, CAHUB, L09, SC01–SC05, SCX00, EDU004, EDU018, ENR005, INS003, INS008, STU007 · JOURNEY-TEACHER invite/claim half |
Classification and limits: `docs/review/q012-fe-verify/BATCH2-EVIDENCE.md`. The Organisation rows (86 IMPLEMENTED-UNVERIFIED, corrected from "78") are planned, not verified: `HOWDI-ORG-VERIFICATION-PLAN-20261107.md`.
