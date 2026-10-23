# HOWDI approved-versus-built inventory — summary

Generated 23 Oct 2026 from worktree `integration/batch-c-candidate-20261021` @ a8909c5 (read-only). Master file: `inventory.csv` (669 rows). Scripts: `build.py`, `post.py` (re-runnable).

## How statuses were assigned (evidence rules)
- Base: Visual Acceptance Ledger `acceptance_status` (519 rows) + Atlas 586 status; founder 23 Oct Auth board for AUTH-01..12; `apps/admin/src` for ADMAPP-* rows.
- **SCREEN-SPECIFIC TEST REFERENCE PRESENT** (label until 23 Oct: SCREEN-SPECIFIC TEST REFERENCE PRESENT) = ledger says functional, every listed route exists in backend source (direct path, mount prefix + segment, or dispatch-table key), and at least one test suite references the screen id or a listed route path (or, for Org/Events/Community, a module-matched `org-pg` file — flagged in notes as not screen-specific). Rows whose only matching suites are known-failing (shop-s2-pg, shop-s3-closure-pg, learn-passport-pg, admin-moderation-pg, old howdi-auth.browser) were downgraded to UNVERIFIED. **No suite was executed for this inventory**; the label means a test exists that exercises it, not that it passed today and not that anyone independently accepted it.
- Ledger "Not applicable (unavailable state)" → NOT BUILT (honest unavailable frame rendered); "Preview only" → PREVIEW-ONLY; "partial function" → PARTIAL; overridden to BLOCKED-PROVIDER (Spark live AI: SP0x/SPK; SP02 has a mock gateway + tests but stays provider-blocked), BLOCKED-APPROVAL (HPay/money H*/P*/PAY/FIN, paid Boost B*, pharmacy MED/Org-Pharmacy, publishing WEB/WBD/Org-Website, lifecycle DEP-020) or HELD (Work — Batch 27).
- design_approval: ledger "Approved Zen V2/V8 frame" → founder-approved frame; ledger/Atlas proposals → approved by global authorisation (founder 22 Oct, HOWDI-FOUNDER-SCREENS-20261022); Atlas "missing source evidence" → no source; Atlas ID collision → proposal pending founder. Design approval ≠ implementation acceptance.
- visual_comparison = none for every row: Atlas reconciliation records 0 pixel-verified screens and no side-by-side comparison artefact was found.

## Headline counts (all 669 rows)
SCREEN-SPECIFIC TEST REFERENCE PRESENT: 219, NOT BUILT: 204, IMPLEMENTED-UNVERIFIED: 63, BLOCKED-APPROVAL: 60, PREVIEW-ONLY: 55, PARTIAL: 47, HELD: 13, BLOCKED-PROVIDER: 8

Design approval × status:

| design_approval | status | rows |
|---|---|---|
| approved by global authorisation | BLOCKED-APPROVAL | 28 |
| approved by global authorisation | BLOCKED-PROVIDER | 3 |
| approved by global authorisation | HELD | 1 |
| approved by global authorisation | IMPLEMENTED-UNVERIFIED | 32 |
| approved by global authorisation | SCREEN-SPECIFIC TEST REFERENCE PRESENT | 159 |
| approved by global authorisation | NOT BUILT | 145 |
| approved by global authorisation | PARTIAL | 7 |
| approved by global authorisation | PREVIEW-ONLY | 31 |
| founder-approved frame | BLOCKED-APPROVAL | 22 |
| founder-approved frame | BLOCKED-PROVIDER | 5 |
| founder-approved frame | HELD | 12 |
| founder-approved frame | IMPLEMENTED-UNVERIFIED | 31 |
| founder-approved frame | SCREEN-SPECIFIC TEST REFERENCE PRESENT | 60 |
| founder-approved frame | NOT BUILT | 12 |
| founder-approved frame | PARTIAL | 40 |
| founder-approved frame | PREVIEW-ONLY | 24 |
| no source | BLOCKED-APPROVAL | 10 |
| no source | NOT BUILT | 47 |

## Counts by module × status
(Atlas-only rows keep their Atlas module code, e.g. ADM, SEC, GID, RSP.)

| Module | NOT BUILT | PARTIAL | PREVIEW-ONLY | IMPLEMENTED-UNVERIFIED | SCREEN-SPECIFIC TEST REFERENCE PRESENT | BLOCKED-APPROVAL | BLOCKED-PROVIDER | HELD | Total |
|---|---|---|---|---|---|---|---|---|---|
| ADM | 21 |  |  |  |  |  |  |  | 21 |
| AGR | 1 |  |  |  |  |  |  |  | 1 |
| ARV | 14 |  |  |  |  |  |  |  | 14 |
| Account |  | 3 | 2 | 3 | 9 | 1 |  |  | 18 |
| Admin app | 11 | 3 | 1 |  | 9 |  |  |  | 24 |
| Agriculture |  |  | 4 | 3 |  |  |  |  | 7 |
| Auth |  | 4 |  | 8 |  |  |  |  | 12 |
| CON | 4 |  |  | 1 |  |  |  |  | 5 |
| Community | 2 |  | 3 |  | 3 |  |  |  | 8 |
| Connect |  | 6 | 3 | 2 | 16 |  |  |  | 27 |
| EDU | 1 |  |  |  |  |  |  |  | 1 |
| Events | 12 |  |  |  | 6 |  |  |  | 18 |
| FIN |  |  |  |  |  | 10 |  |  | 10 |
| Family | 7 |  |  |  |  |  |  |  | 7 |
| GID | 7 |  |  |  |  |  |  |  | 7 |
| Home | 7 | 8 | 19 | 14 | 2 |  |  |  | 50 |
| INS | 1 |  |  |  |  |  |  |  | 1 |
| INT | 2 |  |  |  |  |  |  |  | 2 |
| Journey |  | 6 |  | 1 |  |  |  |  | 7 |
| LAD | 3 |  |  |  |  |  |  |  | 3 |
| LIF | 2 |  |  |  |  |  |  |  | 2 |
| Learn |  | 3 | 3 |  | 13 |  |  |  | 19 |
| Life | 16 |  |  |  |  |  |  |  | 16 |
| Move | 1 | 1 | 1 | 2 | 8 | 2 |  |  | 15 |
| ORG | 4 |  |  |  |  |  |  |  | 4 |
| Org-Admin | 4 |  |  |  | 17 |  |  |  | 21 |
| Org-Business |  | 7 | 4 |  | 3 |  |  |  | 14 |
| Org-Employee | 2 |  |  |  | 10 |  |  |  | 12 |
| Org-Grocery |  |  |  |  | 10 |  |  |  | 10 |
| Org-HR | 3 |  |  |  | 11 |  |  |  | 14 |
| Org-Hospitality | 2 |  |  |  | 15 |  |  |  | 17 |
| Org-POS | 2 |  |  |  | 12 |  |  |  | 14 |
| Org-Pharmacy |  |  |  |  | 3 | 9 |  |  | 12 |
| Org-Sales | 1 |  |  |  | 15 |  |  |  | 16 |
| Org-Setup | 10 |  |  |  |  |  |  |  | 10 |
| Org-Store | 1 |  |  |  | 10 |  |  |  | 11 |
| Org-Website |  |  |  |  | 7 | 10 |  |  | 17 |
| Other |  |  | 2 |  |  |  |  |  | 2 |
| PAY |  |  |  |  |  | 1 |  |  | 1 |
| RID | 1 |  |  |  |  |  |  |  | 1 |
| RSP | 13 |  |  |  |  |  |  |  | 13 |
| SEC | 12 |  |  |  |  |  |  |  | 12 |
| SHP | 1 |  |  |  |  |  |  |  | 1 |
| SPK |  |  |  |  |  |  | 2 |  | 2 |
| School | 15 | 1 | 1 | 5 | 19 |  |  |  | 41 |
| Shop | 2 | 2 | 2 | 1 | 9 | 1 |  |  | 17 |
| Spark | 5 | 3 | 6 | 4 | 3 | 24 | 6 |  | 51 |
| Sports | 6 |  |  | 18 |  |  |  |  | 24 |
| Studio | 3 |  | 4 | 1 | 2 |  |  |  | 10 |
| TCH | 3 |  |  |  |  |  |  |  | 3 |
| VEN | 2 |  |  |  |  |  |  |  | 2 |
| WBD |  |  |  |  |  | 1 |  |  | 1 |
| Work |  |  |  |  | 7 | 1 |  | 13 | 21 |
| **All** | **204** | **47** | **55** | **63** | **219** | **60** | **8** | **13** | **669** |

## Counts by role
| Role | NOT BUILT | PARTIAL | PREVIEW-ONLY | IMPLEMENTED-UNVERIFIED | SCREEN-SPECIFIC TEST REFERENCE PRESENT | BLOCKED-APPROVAL | BLOCKED-PROVIDER | HELD | Total |
|---|---|---|---|---|---|---|---|---|---|
| customer | 85 | 26 | 44 | 53 | 51 | 29 | 8 | 11 | 307 |
| driver/rider | 1 | 2 | 2 | 1 | 10 | 1 |  | 1 | 18 |
| org roles | 15 | 1 |  |  | 56 | 9 |  |  | 81 |
| staff/admin | 73 | 4 | 1 | 4 | 9 | 10 |  |  | 101 |
| teacher/learner | 21 | 5 | 4 | 5 | 32 |  |  | 1 | 68 |
| vendor/seller | 8 | 8 | 4 |  | 57 | 11 |  |  | 88 |
| worker | 1 | 1 |  |  | 4 |  |  |  | 6 |

## Deduplication and ID collisions
- Ledger ids and Atlas ids share no literal ids; after removing the hyphen 281 Atlas ids equal ledger ids (e.g. `INT-001`→`INT001`). A further set merges by the Atlas "Approved proof(s)" column when it cites exactly one ledger id, then by exact normalised title. 586 Atlas + 519 ledger → 638 screen rows (+12 AUTH, +11 ADMAPP, +13 AD/AJ, +7 journeys = 669).
- **Ledger rows absorbing more than one Atlas id (51)** — same screen proof reused by several Atlas entries; treat as one build item unless the founder says otherwise:
- G01: Atlas INT-008, HOM-001
- G03: Atlas HOM-002, HOM-003
- G12: Atlas HOM-011, HOM-012
- Q01: Atlas INT-007, GID-010, GID-011
- Q02: Atlas GID-013, GID-014
- G05: Atlas GID-008, HOM-004, HOM-005
- G09: Atlas ART-001, TCH-001
- C02: Atlas CON-004, CON-005
- C09: Atlas FIL-006, AGR-012
- C12: Atlas CON-012, CON-013, EDU-019
- C14: Atlas CON-003, ART-004, FIL-009
- C15: Atlas ART-002, ART-003, ART-008
- C18: Atlas CON-018, FIL-010
- SH01: Atlas SHP-001, GRO-001
- SH03: Atlas SHP-004, SHP-005
- SH05: Atlas SHP-007, SHP-008
- SH06: Atlas SHP-009, SHP-010, SHP-015
- H09: Atlas PAY-008, PAY-009, VEN-012, ART-012
- H11: Atlas GID-015, PAY-002
- SP02: Atlas SPK-002, SPK-005
- SV12: Atlas SPK-015, SPK-016
- M04: Atlas MOV-006, RID-011
- M07: Atlas MOV-004, MOV-005
- M09: Atlas MOV-002, MOV-003, RID-007
- M10: Atlas RID-001, RID-002
- M11: Atlas MOV-007, MOV-008, RID-003, RID-004, RID-005
- T02: Atlas TCH-009, TCH-010
- W02: Atlas WRK-006, AGR-010
- W06: Atlas WRK-011, WRK-012
- W07: Atlas WRK-013, WRK-014
- W09: Atlas WRK-002, WRK-003, WRK-004
- W10: Atlas WRK-005, WRK-007
- L04: Atlas ENR-002, ENR-010
- CA01: Atlas EDU-014, STU-001
- CA02: Atlas EDU-017, STU-003, INS-004
- CA03: Atlas EDU-015, STU-005
- CA04: Atlas EDU-003, EDU-007
- CA05: Atlas EDU-011, EDU-012, EDU-013
- CA06: Atlas ENR-012, INS-002
- CA07: Atlas FAM-001, EDU-010, ENR-004
- CA08: Atlas EDU-009, STU-004, STU-006
- F01: Atlas FIL-001, FIL-002
- F04: Atlas ART-005, FIL-004
- K01: Atlas AGR-004, AGR-005
- K02: Atlas AGR-008, AGR-009
- CV01: Atlas CIV-001, CIV-002, CIV-003
- BZ01: Atlas VEN-001, VEN-003
- BZ05: Atlas VEN-008, VEN-009, VEN-010
- BZ06: Atlas VEN-004, WEB-001, WEB-003, WEB-007, WEB-008
- BZ07: Atlas WEB-011, WEB-012, WEB-013, WEB-014, WBD-004
- ORG013: Atlas ORG-013, ADM-006
- **ID collisions (5)**:
- **HRM-003**: Atlas id normalises to ledger HRM003 ("Career listings") but cites approved proof ST02
- **EMP-001**: Atlas id normalises to ledger EMP001 ("Employee workspace") but cites approved proof WP01
- **OAD-001**: Atlas id normalises to ledger OAD001 ("Org dashboard") but cites approved proof BZD1
- **RSP-T02**: Atlas: BLOCKED — ID COLLISION, needs founder/ChatGPT clarification (proof X04)
- **RSP-W01**: Atlas: BLOCKED — ID COLLISION, needs founder/ChatGPT clarification (proof X01)
- **Auth duplicates**: ledger INT001–INT004 (preview-only Home onboarding) duplicate AUTH-01..04 from the founder board; Atlas GID-001..005, GID-009, GID-012, INT-005..007 are covered by AUTH-05..11. Kept as separate rows with cross-references; AUTH-* is authoritative.
- Admin approved proofs AD01–AD06 / AJ01–AJ07 exist only in the Atlas reconciliation text (no ledger rows, no per-screen PDF list — ADMIN-VISUAL-002 source missing).

## Discrepancies (ledger / Atlas / trackers / code)
1. **Auth**: Atlas lists INT-001..004 as "proposal awaiting founder approval" and GID-001..005 as "missing source"; founder 23 Oct board now approves them and code exists (8477124, 71ba884). Ledger has no Auth rows at all.
2. **AI Task Tracker HOWDI-AUTH-DEFECT-P0** says frame 07 shows 6 boxes and the 4-digit backend awaits approval — stale; OTP-4 (71ba884, a8909c5) implements 4 digits with `otp4-pg` and `otp4-unit.test.cjs`.
3. **HOWDI-SPARK-MOCK-GATEWAY-20261021** "AUTHORIZED — NOT IMPLEMENTED" — stale: `backend/tests/spark-gateway-pg` and `apps/customer/tests/zen-spark-sp02.browser.mjs` exist.
4. **HOWDI-ADM-ACTOR-001** "not yet reported implemented" — stale: `backend/tests/adm-actor-pg` exists.
5. **HOWDI-OCT22-18** says X24 Life Moments not implemented; CB01-RECON corrected to implemented; ledger still shows X24 as partial function.
6. **HOWDI-SCHOOL-OS-20261016-01** "nothing built yet" superseded by 20261020 rows; School has 41 ledger rows, 15 still unavailable-state.
7. **Atlas (21 Oct)** reports 101 implemented / 0 pixel-verified and only 1 approved-not-implemented (ARV-011), but the ledger (22 Oct) classifies 180 screens as proposals and 120 as unavailable frames — Atlas "implemented" ≠ ledger "functional".
8. **Atlas DEP-023 / DEP-026** (Connect Join-the-Vibe, Shop cart) registered MISSING; CB-01 (f87b083…163043f) delivered them locally — register stale; acceptance pending.
9. **META-WHATSAPP-OTP-01** "assigned" and Batch 007 Google auth "BLOCKED"; AUTH-06 labels Google/WhatsApp "not connected" — consistent, but tracker has no owner/date for closure.
10. **Spark Master Tracker** (1-hRd8…): its "00 START HERE" tab is the 11 Oct Founder Control Center (security HOLD, visuals OPEN) — older than all repo evidence; not reconciled further.
11. Ledger file paths: all exist in the worktree. All ledger routes were found in backend source after accounting for mount-prefix/dispatch-table routing.
12. Sports (18 rows): ledger functional and routes exist in `backend/sports-v8.cjs`, but no test suite references them → UNVERIFIED.

## Approved items that are NOT BUILT, PARTIAL, PREVIEW-ONLY or UNVERIFIED
(Excludes BLOCKED-APPROVAL / BLOCKED-PROVIDER / HELD — see plan.md "not activatable".)

### Founder-approved frames
- **IMPLEMENTED-UNVERIFIED · Account** (3): G06, G08, G15
- **IMPLEMENTED-UNVERIFIED · Auth** (8): AUTH-01, AUTH-05, AUTH-07, AUTH-08, AUTH-09, AUTH-10, AUTH-11, AUTH-12
- **IMPLEMENTED-UNVERIFIED · Connect** (2): C06, C18
- **IMPLEMENTED-UNVERIFIED · Home** (14): G03, G10, G12, Q01, Q02, Q03, X02, X03, X06, X09, X10, X23, XA02, XA03
- **IMPLEMENTED-UNVERIFIED · Move** (2): M04, M11
- **IMPLEMENTED-UNVERIFIED · School** (1): CA02
- **IMPLEMENTED-UNVERIFIED · Shop** (1): SH12
- **NOT BUILT · ARV** (1): ARV-011
- **NOT BUILT · Admin app** (11): AD01, AD02, AD03, AD04, AD05, AD06, AJ02, AJ03, AJ04, AJ05, AJ06
- **PARTIAL · Account** (3): G09, G14, G21
- **PARTIAL · Admin app** (2): AJ01, AJ07
- **PARTIAL · Auth** (4): AUTH-02, AUTH-03, AUTH-04, AUTH-06
- **PARTIAL · Connect** (6): C04, C05, C12, C14, C15, C17
- **PARTIAL · Home** (8): X01, X07, X20, X21, X22, X24, X26, XA01
- **PARTIAL · Learn** (3): L06, L08, R11
- **PARTIAL · Move** (1): M12
- **PARTIAL · Org-Business** (7): BZ04, BZ05, BZ08, BZ09, BZ10, BZD1, BZD2
- **PARTIAL · School** (1): CA03
- **PARTIAL · Shop** (2): SH03, SH04
- **PARTIAL · Spark** (3): SV02, SV09, SV10
- **PREVIEW-ONLY · Account** (2): G13, G16
- **PREVIEW-ONLY · Agriculture** (3): K01, K02, K03
- **PREVIEW-ONLY · Community** (3): CV01, CV02, CV03
- **PREVIEW-ONLY · Connect** (1): C16
- **PREVIEW-ONLY · Home** (3): G17, G18, G19
- **PREVIEW-ONLY · Learn** (1): L02
- **PREVIEW-ONLY · Move** (1): M07
- **PREVIEW-ONLY · Org-Business** (3): BZ06, BZ07, BZ12
- **PREVIEW-ONLY · Shop** (1): SH08
- **PREVIEW-ONLY · Spark** (2): R06, SV01
- **PREVIEW-ONLY · Studio** (4): F01, F02, F03, F04

### Approved by global authorisation (no individual frame)
- **IMPLEMENTED-UNVERIFIED · Agriculture** (3): AGR002, AGR003, AGR011
- **IMPLEMENTED-UNVERIFIED · CON** (1): CON-015
- **IMPLEMENTED-UNVERIFIED · Journey** (1): JOURNEY-CUSTOMER
- **IMPLEMENTED-UNVERIFIED · School** (4): EDU018, INS003, INS008, STU007
- **IMPLEMENTED-UNVERIFIED · Spark** (4): SPK011, SPK012, SPK013, SPK014
- **IMPLEMENTED-UNVERIFIED · Sports** (18): SPD001, SPD002, SPD003, SPD004, SPT001, SPT003, SPT004, SPT005, SPT006, SPT007, SPT008, SPT009, SPT010, SPT011, SPT012, SPT014, SPT015, SPT018
- **IMPLEMENTED-UNVERIFIED · Studio** (1): ART006
- **NOT BUILT · ADM** (2): ADM-005, ADM-007
- **NOT BUILT · AGR** (1): AGR-001
- **NOT BUILT · ARV** (10): ARV-001, ARV-002, ARV-003, ARV-004, ARV-005, ARV-006, ARV-007, ARV-012, ARV-013, ARV-014
- **NOT BUILT · CON** (4): CON-002, CON-008, CON-014, CON-016
- **NOT BUILT · Community** (2): CIV008, CIV009
- **NOT BUILT · EDU** (1): EDU-008
- **NOT BUILT · Events** (12): EVT004, EVT008, EVT009, EVT010, EVT011, EVT012, EVT013, EVT014, EVT015, EVT016, EVT017, EVT018
- **NOT BUILT · Family** (7): FAM002, FAM003, FAM004, FAM005, FAM006, FAM007, FAM008
- **NOT BUILT · GID** (2): GID-007, GID-017
- **NOT BUILT · Home** (7): GID009, GID012, X04, X05, X08, X11, XA04
- **NOT BUILT · INS** (1): INS-001
- **NOT BUILT · INT** (1): INT-006
- **NOT BUILT · LAD** (3): LAD-001, LAD-002, LAD-003
- **NOT BUILT · Life** (16): LIF003, LIF004, LIF005, LIF006, LIF007, LIF008, LIF009, LIF010, LIF011, LIF012, LIF013, LIF014, LIF015, LIF016, LIF017, LIF018
- **NOT BUILT · Move** (1): M08
- **NOT BUILT · Org-Admin** (4): OAD004, OAD007, ORG016, ORG018
- **NOT BUILT · Org-Employee** (2): EMP009, EMP010
- **NOT BUILT · Org-HR** (3): HRM003, HRM004, HRM012
- **NOT BUILT · Org-Hospitality** (2): HOT001, HOT008
- **NOT BUILT · Org-POS** (2): POS002, POS012
- **NOT BUILT · Org-Sales** (1): CRM015
- **NOT BUILT · Org-Setup** (10): CFG001, CFG002, CFG003, CFG004, CFG005, CFG006, CFG007, CFG008, CFG009, CFG010
- **NOT BUILT · Org-Store** (1): STR001
- **NOT BUILT · RID** (1): RID-006
- **NOT BUILT · RSP** (11): RSP-T01, RSP-T03, RSP-T04, RSP-T06, RSP-T07, RSP-T08, RSP-T09, RSP-T10, RSP-W02, RSP-W03, RSP-W04
- **NOT BUILT · SEC** (1): SEC-008
- **NOT BUILT · SHP** (1): SHP-002
- **NOT BUILT · School** (15): EDU001, EDU020, ENR001, ENR003, ENR005, ENR006, ENR008, ENR009, ENR011, ENR013, ENR014, ENR016, ENR018, INS005, INS006
- **NOT BUILT · Shop** (2): SHP014, SHP016
- **NOT BUILT · Spark** (5): SV03, SV04, SV05, SV06, SV12
- **NOT BUILT · Sports** (6): SPD005, SPD006, SPT002, SPT013, SPT016, SPT017
- **NOT BUILT · Studio** (3): ART011, FIL005, FIL007
- **NOT BUILT · TCH** (3): TCH-002, TCH-008, TCH-014
- **NOT BUILT · VEN** (2): VEN-002, VEN-013
- **PARTIAL · Admin app** (1): ADMAPP-disputes
- **PARTIAL · Journey** (6): JOURNEY-VENDOR, JOURNEY-WORKER, JOURNEY-TEACHER, JOURNEY-DRIVER, JOURNEY-ORG ROLES, JOURNEY-STAFF
- **PREVIEW-ONLY · Admin app** (1): ADMAPP-more
- **PREVIEW-ONLY · Agriculture** (1): K04
- **PREVIEW-ONLY · Connect** (2): CNX00, CNX01
- **PREVIEW-ONLY · Home** (16): G11, INT001, INT002, INT003, INT004, Q04, SM01, SYS003, SYS004, SYS005, SYS006, SYS007, SYS008, SYS009, X25, X30
- **PREVIEW-ONLY · Learn** (2): L07, L09
- **PREVIEW-ONLY · Org-Business** (1): BZ11
- **PREVIEW-ONLY · Other** (2): ST01, ST02
- **PREVIEW-ONLY · School** (1): SCX00
- **PREVIEW-ONLY · Shop** (1): SH10
- **PREVIEW-ONLY · Spark** (4): R05, SV07, SV08, SV11

## Open defects carried into the plan
Connect heading overlap at 1440px; mobile dark-mode header stays light; shop-s2-pg and shop-s3-closure-pg crash on duplicate username in shared DB; learn-passport-pg runner missing env; admin-moderation-pg intermittent race; old auth browser test waits for removed `[data-howdi-home]`; 17 hermetic baseline failures.

## Sources not read / limits
- Google Sheets: AI Task Tracker read (rows 1–206). Other Master Tracker tabs (MOVE Final Tracker, K5 Tracker, Test Gates) not read. Spark Master Tracker: only "00 START HERE" read.
- No tests were executed; no screenshots compared.
