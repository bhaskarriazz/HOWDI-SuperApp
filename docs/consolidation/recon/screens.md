# Zen V2/V8 screen registry — customer app (branch integration/batch-c-candidate-20261021)

Source of IDs: the seven Zen module SCREENS maps (home/shop/move/work/learn/spark/roles), enumerated by bundling the real module files with rolldown (ids.json), plus the Connect C-screens that App.jsx routes by connectView. Total rows: 519 (498 Zen-module IDs + 21 Connect).

Status rules: LIVE = approved frame, real backend routes, no sample data. PARTIAL = real routes plus preview/unavailable parts. PROPOSAL-LIVE = no approved frame ('Proposal' pill / 'NEW PROPOSAL' / 'founder visual approval pending') but real routes. PREVIEW = Preview/Proposal/sample-labelled, no backend call (device-local or static). UNAVAILABLE = honest 'not available yet' (Pend()/make()/pend() stubs, hubs' children).

## Counts per module

| module | LIVE | PARTIAL | PROPOSAL-LIVE | PREVIEW | UNAVAILABLE | total |
|---|---:|---:|---:|---:|---:|---:|
| Home | 16 | 8 | 0 | 19 | 7 | 50 |
| Account | 8 | 4 | 4 | 2 | 0 | 18 |
| Connect | 16 | 6 | 2 | 3 | 0 | 27 |
| Shop | 9 | 3 | 1 | 2 | 2 | 17 |
| Spark | 2 | 16 | 5 | 23 | 5 | 51 |
| Move | 9 | 3 | 1 | 1 | 1 | 15 |
| Work | 6 | 11 | 1 | 3 | 0 | 21 |
| Learn | 5 | 3 | 8 | 3 | 0 | 19 |
| School | 9 | 1 | 15 | 1 | 15 | 41 |
| Sports | 0 | 0 | 18 | 0 | 6 | 24 |
| Studio | 0 | 0 | 3 | 4 | 3 | 10 |
| Agriculture | 0 | 0 | 3 | 4 | 0 | 7 |
| Events | 0 | 0 | 6 | 0 | 12 | 18 |
| Community | 0 | 0 | 3 | 3 | 2 | 8 |
| Family | 0 | 0 | 0 | 0 | 7 | 7 |
| Life | 0 | 0 | 0 | 0 | 16 | 16 |
| Org-Business | 3 | 7 | 0 | 4 | 0 | 14 |
| Org-Admin | 0 | 0 | 17 | 0 | 4 | 21 |
| Org-Setup | 0 | 0 | 0 | 0 | 10 | 10 |
| Org-Sales | 0 | 0 | 15 | 0 | 1 | 16 |
| Org-HR | 0 | 0 | 11 | 0 | 3 | 14 |
| Org-Employee | 0 | 0 | 10 | 0 | 2 | 12 |
| Org-POS | 0 | 0 | 12 | 0 | 2 | 14 |
| Org-Store | 0 | 0 | 10 | 0 | 1 | 11 |
| Org-Grocery | 0 | 0 | 10 | 0 | 0 | 10 |
| Org-Hospitality | 0 | 0 | 15 | 0 | 2 | 17 |
| Org-Pharmacy | 0 | 0 | 3 | 0 | 9 | 12 |
| Org-Website | 0 | 0 | 7 | 0 | 10 | 17 |
| Other | 0 | 0 | 0 | 2 | 0 | 2 |
| **all** | **83** | **62** | **180** | **74** | **120** | **519** |

## PROPOSAL-LIVE screens (180)

- **Account** (4): ADR1, G25, RW01, SUPACC1
- **Connect** (2): CNXKNOW1, CON011
- **Shop** (1): SHP013
- **Spark** (5): SPK010, SPK011, SPK012, SPK013, SPK014
- **Move** (1): RID008
- **Work** (1): TA01
- **Learn** (8): CAHUB, LNX01, TCH004, TCH005, TCH006, TCH007, TCH012, TCHWK1
- **School** (15): EDU004, EDU005, EDU006, EDU016, EDU018, INS003, INS007, INS008, SC01, SC02, SC03, SC04, SC05, STU002, STU007
- **Sports** (18): SPD001, SPD002, SPD003, SPD004, SPT001, SPT003, SPT004, SPT005, SPT006, SPT007, SPT008, SPT009, SPT010, SPT011, SPT012, SPT014, SPT015, SPT018
- **Studio** (3): ART006, ART007, ART010
- **Agriculture** (3): AGR002, AGR003, AGR011
- **Events** (6): EVT001, EVT002, EVT003, EVT005, EVT006, EVT007
- **Community** (3): CIV006, CIV007, CIV010
- **Org-Admin** (17): OAD001, OAD002, OAD003, OAD005, OAD006, OAD008, ORG001, ORG006, ORG007, ORG008, ORG009, ORG010, ORG011, ORG013, ORG014, ORG015, ORG017
- **Org-Sales** (15): CRM001, CRM002, CRM003, CRM004, CRM005, CRM006, CRM007, CRM008, CRM009, CRM010, CRM011, CRM012, CRM013, CRM014, CRM016
- **Org-HR** (11): HRM001, HRM002, HRM005, HRM006, HRM007, HRM008, HRM009, HRM010, HRM011, HRM013, HRM014
- **Org-Employee** (10): EMP001, EMP002, EMP003, EMP004, EMP005, EMP006, EMP007, EMP008, EMP011, EMP012
- **Org-POS** (12): POS001, POS003, POS004, POS005, POS006, POS007, POS008, POS009, POS010, POS011, POS013, POS014
- **Org-Store** (10): STR002, STR003, STR004, STR005, STR006, STR007, STR008, STR009, STR010, STRPO1
- **Org-Grocery** (10): GRO002, GRO003, GRO004, GRO005, GRO006, GRO007, GRO008, GRO009, GRO010, GRORET1
- **Org-Hospitality** (15): BOOKHOS1, HOT002, HOT003, HOT004, HOT005, HOT006, HOT007, HOT009, HOT010, HOT011, HOT012, HOT013, HOT014, HOTHK1, HOTRS1
- **Org-Pharmacy** (3): MED002, MED003, MED011
- **Org-Website** (7): WEB002, WEB004, WEB009, WEB010, WEB015, WEB016, WEB017

Non-Atlas IDs among them: STRPO1, GRORET1, HOTHK1, HOTRS1, CNXKNOW1, LNX01, TCHWK1, SUPACC1, BOOKHOS1, ADR1, RW01, TA01, CAHUB. RID008 carries a 'Preview' pill but the footer says 'New Zen V2 proposal' and it calls real /api/v8/rides routes.

## Handoff 'unsupported' IDs — confirmed status

| id | status | rendered text (start) |
|---|---|---|
| SPT002 | UNAVAILABLE | Live scores Proposal This part of Sports isn't available yet — live scores, live scoring, fan clubs and match  |
| SPT013 | UNAVAILABLE | Live scoring (scorer) Proposal This part of Sports isn't available yet — live scores, live scoring, fan clubs  |
| SPT016 | UNAVAILABLE | Fan club & community Proposal This part of Sports isn't available yet — live scores, live scoring, fan clubs a |
| SPT017 | UNAVAILABLE | Match tickets Proposal This part of Sports isn't available yet — live scores, live scoring, fan clubs and matc |
| SPD005 | UNAVAILABLE | Sports operations (admin) Proposal This sports operations tool isn't available yet — platform-wide operations  |
| SPD006 | UNAVAILABLE | Venue & academy verification (admin) Proposal This sports operations tool isn't available yet — platform-wide  |
| POS002 | UNAVAILABLE | Cashier PIN sign-in Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| POS012 | UNAVAILABLE | Offline queue Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| HOT001 | UNAVAILABLE | Hospitality discovery Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| HOT008 | UNAVAILABLE | Restaurant discovery Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| HRM003 | UNAVAILABLE | Career listings Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| HRM004 | UNAVAILABLE | Candidate application Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| HRM012 | UNAVAILABLE | Payroll summary Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| EMP009 | UNAVAILABLE | My payslips Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| EMP010 | UNAVAILABLE | Payslip detail Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| FIL005 | UNAVAILABLE | Trailer and media Proposal This isn't available in the app yet. Nothing is listed, sold, booked or paid, and n |
| FIL007 | UNAVAILABLE | Film event listing Proposal This isn't available in the app yet. Nothing is listed, sold, booked or paid, and  |
| SHP014 | UNAVAILABLE | Promotions and coupons Proposal This isn't available in the app yet. Nothing is listed, sold, booked or paid,  |
| SHP016 | UNAVAILABLE | Customer support Proposal This isn't available in the app yet. Nothing is listed, sold, booked or paid, and no |
| CFG001 | UNAVAILABLE | Setup Studio Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| CFG002 | UNAVAILABLE | Template picker Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| CFG003 | UNAVAILABLE | Module catalogue Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| CFG004 | UNAVAILABLE | Custom fields Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| CFG005 | UNAVAILABLE | Form builder Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| CFG006 | UNAVAILABLE | Pipeline stages Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| CFG007 | UNAVAILABLE | Automation builder Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| CFG008 | UNAVAILABLE | Preview & test Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| CFG009 | UNAVAILABLE | Publish configuration Proposal New Zen V2 proposal — awaiting final visual acceptance. |
| CFG010 | UNAVAILABLE | Plans & entitlements Proposal New Zen V2 proposal — awaiting final visual acceptance. |

All 29 are registered and render the honest 'not available yet' state (CFG001 is the Setup Studio hub listing CFG002–010 as 'Not available yet'; HOT001 is the Hospitality hub whose children HOT002–014 are live).

## API paths worth a backend check

Quick grep of backend/ (another agent owns the authoritative check):

- **/api/connect/prompts** (C04 StoryCreateV2 trending prompts, PromptsV2 JV02/JV03/JV05 list/detail/create) — no match anywhere in backend/*.cjs or server.js; only admin 'smartview/prompts' exists. Likely missing.
- **/api/v8/org/{crm2,ops,hr2,pos,grocery,hospitality,pharmacy,web,community,membership}** — literal prefixes not found because org-routes-v8.cjs mounts sub-routers by relative path; the files org-crm2.cjs, org-ops.cjs, org-hr2.cjs, org-pos.cjs, org-grocery.cjs, org-hospitality.cjs, org-pharmacy.cjs, org-website.cjs, org-community.cjs, org-membership.cjs all exist. Verify mount prefixes (e.g. /api/v8/org/web vs website, /api/v8/org/crm2).
- **/api/v8/org/shop/*** (SH11/SH12 grocery-by-code) and **/api/v8/org/guest/*** (BOOKHOS1) — single match each (org-shop.cjs, org-guest.cjs); verify they are mounted in server.js.
- **/api/v8/sports/*** (sports-v8.cjs), **/api/v8/studio/*** (studio-v8.cjs), **/api/v8/support-access** (admin-support-access.cjs), **/api/v8/spark/*** (spark-gateway.cjs), **/api/v8/boost/requests, /api/v8/smartview/reports, /api/v8/subscriptions/plans** (customer-bridge.cjs) — files exist; one-match-only prefixes, verify mounting.
- Legacy Home routes with a single match: /api/auth/sessions/me, /api/auth/logout-all-devices, /api/rewards/wallet/me, /api/subscription/user/me, /api/support/tickets/me, /api/communications/user/me, /api/works/customer/notifications, /api/vendor/me.
- G04 merges five notification endpoints (/api/notifications/me, /api/communications/user/me, /api/works/customer/notifications, /api/connect/notifications, /api/v8/works/notifications) plus three read/read-all variants each — any one 404 is tolerated by the merge but worth confirming.
- Org screens derived from one-line export maps (orgStore/orgSales/orgHospitality/orgBatch15/orgBatch16/orgOps): routes were resolved from the file's prefix constants; relative action paths (e.g. POS Sale → /bill/new, /bill/line/remove, /bill/discount; GRO orders → /orders/pick|substitute|pick-start|pack|ready|dispatch|collected|delivered|cancel) were attached to the dominant prefix and may need confirming against the router.

## Notes

- ID collisions resolved by spread order in home/extra/index.js: ORGSETUP (orgWork/orgBatch16/orgOps LIVE versions) overrides org.jsx for ORG001, ORG006, ORG007, ORG009, ORG010, OAD003, OAD008, ORG014, ORG015. ORG013 'Organization directory' remains the org.jsx 'Mine' list.
- X01–X04 are deprecated aliases of XA01–XA04 (kept for deep links); counted as separate rows.
- SPK010–014 and SP02 talk to the real Spark gateway but only the MOCK provider exists ('Test mode').
- All HPay money actions (H*, SH05 checkout, M05/R08 payment, W12 payouts, P03) are inactive: payment gateway not integrated.
- Connect C13 (Live create) has no separate component; LiveEntryV2 in LiveV2.jsx covers it and is labelled NEW PROPOSAL. MSG-012..016 (HPayUtilities) are V8 boards, not Zen, and are omitted.
- SSR (react-dom renderToString with a signed-in fake ctx) was used to read labels; effects do not run in SSR so routes come from static analysis of each component block (blocks.mjs/map.mjs) and file header comments. Move (useMove context) and Shop SH01–SH05 (useSyncExternalStore) did not SSR; their statuses come from the file headers.
