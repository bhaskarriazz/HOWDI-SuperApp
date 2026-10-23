# HOWDI completion plan (dependency-ordered) — proposal

Basis: `inventory.csv` / `summary.md` (23 Oct 2026, worktree @ a8909c5). Nothing here is authorised beyond what the founder has already approved. Design approval is not implementation acceptance: each batch closes only when its acceptance criteria pass on real PostgreSQL and in the browser, followed by founder visual review. Local commits only.

## Batch 0: Test harness stabilisation (before more features)
- **Scope:** no screens. Fix shop-s2-pg and shop-s3-closure-pg (unique synthetic usernames per run or per-suite DB); add the missing env to the learn-passport-pg runner; make admin-moderation-pg deterministic (await the claim/escalate ordering); update `customer:howdi-auth.browser.mjs` to the new Home marker or retire it in favour of `auth-v2/onboarding-journey.browser.mjs`; triage the 17 hermetic baseline failures as fixed, quarantined with a reason, or obsolete.
- **Backend dependencies:** DEP-074, DEP-075.
- **Acceptance:** every `-pg/run.cjs` and `tests/*.test.cjs` passes twice in a row on a fresh database. The baseline failure list is committed as a file with a reason for each.

## Batch 1: Security and auth foundations (P0)
- **Screens:** AUTH-01..AUTH-12 (finish them), GID-006/007/018, G16 (recovery), G20/G21 (sessions and logout only; deletion stays blocked), SYS-004 (session expired).
- **Backend:** OTP-4 independent security review (otp4-pg, otp4-unit, sr04-pg); create-account OTP for new accounts (frame 07 currently runs only on the code-login path, because server codes exist only for existing accounts); session token review (HOWDI-AUTH-SEC-REVIEW: user id embedded in the token); DEP-001 (founder decides whether to port, adopt or retire the Google verifier/email-auth branch); DEP-002 (vendor-register phone binding); DEP-010 (session status); SR-03/SR-04 13 open gates.
- **Tests to add:** browser tests for the full 12-step journey (new user, returning user, interrupted resume, @username sign-in, locked-out OTP, dark/light on step 11); PG test that issues a new-account OTP; negative tests for OTP brute force and lockout across instances.
- **Acceptance:** founder visual sign-off on 01–12 (02–04 need original artwork instead of the board crops); independent security review signed; Google/WhatsApp stay visibly "not connected" until a provider is approved.

## Batch 2: Make the partial core-customer screens fully working, and verify them
- **Screens (founder-approved frames, PARTIAL or UNVERIFIED):** G03, G06, G08, G09, G10, G12, G14, G15, Q01–Q03, X01, X02, X03, X06, X07, X09, X10, X20–X24, X26, X23, XA01–XA03, C04, C05, C06, C12, C14, C15, C17, C18, SH03, SH04, SH12, M04, M11, M12, CA02, CA03, R11.
- **Backend:** CB-01 acceptance (Connect prompts DEP-023, Shop account cart DEP-026); DEP-013 Connect; DEP-015/DEP-030 notifications delivery; DEP-057 profile categories; X24 moments column (contract approved in OCT22-18).
- **Fix defects:** Connect heading overlap at 1440px; mobile dark-mode header stays light.
- **Tests to add:** one screen-id-tagged browser test per screen at 390/768/1280/1440 widths; PG tests for every write route; a test that pins the cart merge when a guest signs in.
- **Acceptance:** every row in this batch reaches SCREEN-SPECIFIC TEST REFERENCE PRESENT in the inventory, its tests executed in the acceptance regression and independently reviewed, with a side-by-side visual comparison artefact saved.

## Batch 3: Admin console
- **Screens:** AD01–AD06, AJ01–AJ07 (AJ04 = ARV-011), ADMAPP-overview, ADMAPP-disputes (non-money parts only), ADMAPP-more stubs, Atlas ARV-001..014.
- **Blocker:** the per-screen ADMIN-VISUAL-002 source list is missing (ADM-001..022, SEC-*, ARV-008..010 are rated "no source"). The founder must supply that list. Until then, build only AD/AJ from the frames already cited.
- **Backend:** DEP-068, DEP-033, DEP-029 (audit), staff MFA and recovery (adm-recovery-pg).
- **Tests to add:** admin-ui-pg cases per AJ step; RBAC deny matrix for every new route; audit immutability.
- **Acceptance:** admin-ui-pg, adm-authz-pg and admin-moderation-pg are green and stable; money controls show HOLD.

## Batch 4: School and Learn completion
- **Screens:** EDU001, EDU020, ENR001–ENR018 (unavailable frames), INS005, INS006, TCH-002/008/014, L02, L07, L09 (preview), L06 and L08 (partial).
- **Backend:** DEP-062, DEP-050, DEP-021 (media); the public "apply from a link" page (DS-20).
- **Note:** certificate discovery in L06 waits for a founder decision (OCT22-11). Build only owner-only views.
- **Acceptance:** school-pg plus the e2e run.mjs pass; learn-passport-pg runs from a clean env.

## Batch 5: Organisation OS completion
- **Screens:** CFG001–CFG010 (DEP-032, currently screen only), OAD004, OAD007, ORG016, ORG018, HRM003, HRM004, HRM012, EMP009, EMP010, POS002, POS012, STR001, HOT001, HOT008, CRM015, plus the RSP-T/W responsive variants.
- **Backend:** DEP-027, DEP-028, DEP-031, DEP-052, DEP-058–061.
- **Tests to add:** screen-specific org-pg cases. Current Org rows hold a test reference only through module-level suites matched by file name.
- **Acceptance:** each Org screen is referenced by a named test.

## Batch 6: Connect extended, Events, Community, Sports, Studio, Family/Life (non-restricted parts)
- **Screens:** EVT004 and EVT008–EVT018, CIV008, CIV009, ART011, FIL005, FIL007, CON-002/008/014/016, Sports SPD001–004 and SPT* (built but no tests: add a sports-pg suite), FAM002–008 and LIF003–018, excluding minors and deceased lifecycle.
- **Backend:** DEP-063, DEP-064, DEP-071.
- **Acceptance:** a sports-pg suite exists and passes; restricted lifecycle paths show honest unavailable states.

## Batch 7: SmartView, Agriculture and the preview-to-live conversions
- **Screens:** SV01–SV12 (several are partial or preview), K01–K03, AGR*, F01–F04, CV01–CV03, BZ04–BZ12, G17–G19 (system states), M07, M08, SH08, SHP014, SHP016.
- **Backend:** DEP-065, DEP-022 (support cases).
- **Acceptance:** each item either moves to SCREEN-SPECIFIC TEST REFERENCE PRESENT (then executed + independently reviewed) or is recorded as an intentional unavailable state.

## Batch 8: Final integrated verification (Wave E)
- Full regression on a fresh PostgreSQL, responsive review at 4 widths for every screen, dark/light review, visual comparison artefacts for all approved frames, independent security review, founder visual acceptance.

---

## Not activatable (do not schedule; list only)
- **BLOCKED-APPROVAL (live money, publishing, pharmacy, lifecycle, paid providers):** H01–H12, P01–P06, PAY-003, FIN-001..010, SH05, M05, R08, W12, B01–B05 and B08 (paid Boost; no real promotion or charge), MED001, MED004–MED010, MED012 (pharmacy), WEB005, WEB006, WEB018, WBD-001, WBD002–WBD009 (public publishing), G20 permanent deletion, minors/deceased lifecycle (DEP-020), DEP-003, DEP-011, DEP-066, DEP-067, DEP-069, DEP-070, DEP-072.
- **BLOCKED-PROVIDER:** SP01–SP06, SPK-004, SPK-009 (Spark live AI; the mock gateway exists). Google sign-in and WhatsApp OTP (AUTH-06) until a provider is approved.
- **HELD (Batch 27, Work lifecycle):** W02, W04–W08, W11, WP01, T01–T04, R10. R09→W04 reschedule wiring is pending a founder direction (OCT22-12).
- **Awaiting founder decision:** Learn certificate discovery (OCT22-11); 130 Atlas "adopt closest proof or NEW" items; ID collisions RSP-T02 (X04), RSP-W01 (X01), HRM-003 (ST02), EMP-001 (WP01), OAD-001 (BZD1); missing source lists (ADMIN-VISUAL-002, FOUNDER-LOGIN-20261009 now superseded by the 23 Oct board, MSG-V2-VIS, VIS-ORG-CF); DEP-004 history rewrite (would need a force-push); restricted items listed in OCT22-13 (G13 privacy, X11 entry, reporter notifications, account-wide mutes).
