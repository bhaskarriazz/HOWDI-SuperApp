# Q-012 Organisation verification — Priority 2 evidence (Claude Code, 9 Nov 2026)

Owner: Claude Code (session_01Px6cai2eGJBMCeQefeP25u). Branch `claude/q012-org-verify-p1-20261108`, continuing from the published P1 commit `1e5fbc85bf1859e3c31e90e948360b1122faf5bc`. The customer **source** tree is byte-identical to `86a17a74602c4031899db81f5e75bdcca18f5ff4`; the build under test (`DIST`) is the `86a17a7` customer build (Vite 8.2.2).

Scope: the four remaining reserved test paths (#74 comments 6720272486 / 6720401121). **Test-only, additive. No product file, no protected file, no backend, no `dist/`, no `node_modules` committed. P1 evidence (`../org-p1/`) is untouched.**

**Label: BROWSER-MOCK.** Every API answer is synthetic (`page.route`). This is not acceptance against the real server, PostgreSQL row isolation, authenticated HTTP, or an approved visual frame, and it grants no integration or release acceptance.

## Files
| Path | Change | Purpose |
|---|---|---|
| `apps/customer/tests/zen-org.harness.mjs` | +45 lines, additive (no existing line changed) | Capability contract for `/crm`, `/crm2`, `/grocery`, `/store`, `/pos`, `/hospitality` (each entry is the base `need(ctx, …)` call read from `backend/org/*.cjs` at 86a17a7); helpers `scr`, `fld`, `formOf`, `row`, `press`, `fill`, `openScreen` |
| `apps/customer/tests/zen-org-sales.browser.mjs` | new | CRM001–CRM014, CRM016 — viewer (crm.view), seller (crm.sell), manager (crm.view + crm.manage) |
| `apps/customer/tests/zen-org-grocery.browser.mjs` | new | GRO002–GRO010 — gro.view plus one of gro.manage / gro.order / gro.pick / gro.deliver; 403 `NOT_YOUR_ORDER` |
| `apps/customer/tests/zen-org-store-pos.browser.mjs` | new | STR003–STR008, STR010, POS001, POS003–POS011, POS013, POS014 — stock.view / stock.manage; POS supervisor, cashier with and without an open shift, lead cashier on another cashier's bill, approver incl. self-approval, manager |
| `apps/customer/tests/zen-org-hospitality.browser.mjs` | new | HOT002–HOT007, HOT009–HOT014, BOOKHOS1 — viewer, front desk, kitchen-only, manager; guest booking (family b) signed out / signed in / consent / account switch |

## Results — 16 runs, one Chromium process per width, strictly serial
| Suite | 390 | 768 | 1280 | 1440 | Rows exercised |
|---|---|---|---|---|---|
| zen-org-sales | 75/75 | 75/75 | 75/75 | 75/75 | 15 |
| zen-org-grocery | 71/71 | 71/71 | 71/71 | 71/71 | 9 |
| zen-org-store-pos | 110/110 | 110/110 | 110/110 | 110/110 | 19 |
| zen-org-hospitality | 104/104 | 104/104 | 104/104 | 104/104 | 13 |
| **Total** | 360 | 360 | 360 | 360 | **1,440 recorded checks, 0 FAIL, all 16 processes exit 0; 56 rows** |

`logs/<suite>-<width>.log` are the exact process outputs; `logs/matrix-summary.log` is the driver's per-run exit/count/seconds line; `logs/row-matrix.log` counts, per row id and width, the recorded checks whose text names that row — all 56 rows have at least one check and no FAIL at each of the four widths. With P1 (30 rows) the 86 IMPLEMENTED-UNVERIFIED rows of the corrected plan now each have mocked-browser checks. That is the whole of the claim: "has passing mocked-browser checks", not "verified" or "accepted".

Screenshots: 160 PNG under `shots-<suite>/` (sales 36, grocery 32, store-pos 52, hospitality 40), viewport captures. Every screenshot carries a dark toast "We couldn't find that. It may have been removed." at the top: it is a harness artefact — the app shell's own non-organisation reads (for example `/api/connect/home`, `/api/works/home`) are deliberately unmocked and answer 404 — not an Organisation screen state. Checksums: `SHA256SUMS.txt`.

P1 regression on the extended harness (390 only, new logs in `logs/p1-regression/`): admin-ops 57/57, employee-hr 37/37, pharmacy-web 30/30 — unchanged from P1.

## Development history (kept honestly; logs in `logs/development/`)
- sales 390 first run: 75/75 (`sales-390.try1.log`).
- grocery 390 first run: the process stopped with a Playwright timeout (`grocery-390.try1.log`): the test expected the opened order lines to stay open after "Picked". They do not (see OBS-ORG-03). The test was changed to record that behaviour and re-open the lines; no product change. Second run 71/71.
- store-pos 390 first run: killed by its own 600 s limit in the last block (`store-pos-390.try1.log`, no result lines). Cause: `zen-journey.harness.mjs` `deep()` waits for the screen root to be visible, which never happens for these roots, so every navigation used its full 15 s. P2 suites now use `openScreen` (waits for the root to be attached). `try2` is the slow re-run I stopped; `try3` is 110/110 in 88 s. `zen-journey.harness.mjs` and the P1 suites were not edited.
- hospitality 390 first run: 104/104.

## Mandatory cases (plan §3.2) — where they run
1 Membership (403 `NOT_A_MEMBER`): CRM005, GRO010, POS014, HOT004. 2 Header: every Space-scoped call carries `X-HOWDI-Space`, `/spaces` carries none — viewer block of every suite; BOOKHOS1 `/guest/*` calls carry none (family b). 3 Same-context account switch A→B: CRM005, GRO005, STR004, HOT014, BOOKHOS1. 4 Stale response discarded after a Space switch: CRM005, GRO005, STR010, HOT014. 5 Read vs write denial per capability: every row that has both. 6 Validation before sending: CRM010, GRO008, HOT010 malformed lines; disabled submit until required fields (CRM002, GRO004, GRO008, STR003, HOT003, HOT010, HOT011); HOT002 hours closing-before-opening; BOOKHOS1 consent gate. 7 Unavailable: CRM001 with 503 `ORG_NOT_READY` (OBS-ORG-01). POS ownership (COR-1): 409 `NO_OPEN_SHIFT` (POS004, POS005, POS013), 403 `NOT_YOUR_BILL` (POS011), 403 `SELF_APPROVAL` ×3 (POS006, POS009, POS010), 409 `BILL_NOT_FINAL` (POS010), 409 `DISCOUNT_NOT_APPROVED` (POS007), batch choice 409 (POS004). Honesty (no payment, refund, courier, publish control): asserted in words and by absent controls on CRM010/016, GRO005/008/010, POS004/007/009/014, HOT007/014, BOOKHOS1.

## Observations — base behaviour recorded, not accepted; no product file changed
All three are in files outside Claude Code's authorised regions (owner: Claude Main, `apps/customer/src/v8/zen/home/extra/`). Owner release is required before any fix.
- **OBS-ORG-02 (data correctness, `orgBatch16.jsx` Targets / `orgWork.jsx` Make):** CRM014 "Set a target" shows "Confirmed order value (₹)" in the Measure chooser, but if the chooser is not touched the request carries no `metric` (the form state only records a change), and the base rule answers 400 "Choose what the target measures." Evidence: check "OBS-ORG-02" in every sales log (request body printed), `shots-sales/CRM014-default-measure-*.png`. Suggested bounded fix: send `v.m || "orders_paise"` (the other forms with a chooser already default this way).
- **OBS-ORG-03 (usability, `orgSales.jsx` OrderCard / Orders2):** on GRO009/GRO010, after any successful order action the list re-reads, the card remounts and the opened lines collapse; the picker must press "Show lines" again after every line. The card's own post-action reload runs on the unmounted instance. Evidence: check "OBS-ORG-03" in every grocery log, `shots-grocery/GRO009-lines-collapsed-*.png`.
- **OBS-ORG-04 (cosmetic, `orgHospitality.jsx` HoursForm):** on HOT002 the weekday labels in the hours grid sit at the bottom of their row and "Saturday" touches the helper text below (`shots-hospitality/HOT002-manager-768.png`). Visual sanity only; these screens carry the "Proposal" pill and have no approved frame.
- OBS-ORG-01 (P1) still holds: 503 on `/spaces` renders the no-organisation copy (CRM001 check).

## What this does not prove
Real server authorisation, PostgreSQL row isolation, authenticated HTTP acceptance, approved-frame visual compliance, keyboard or screen-reader behaviour, in-app sign-out without a reload (the account switch reloads the page; the POS screen keeps the bill number in a module variable that a reload clears), or any behaviour of the 82 Organisation rows outside the 86.

## Environment
Node v22.23.4 · Vite 8.2.2 · Playwright 1.63.0 (`/opt/node-tools/node_modules/playwright/index.mjs`) · Chromium build 1243 · `DIST=/home/user/HOWDISHOP/apps/customer/dist` (86a17a7 build) · per run: `PLAYWRIGHT=… WIDTHS=<w> DIST=… SHOTS=<dir> timeout 1700 node tests/zen-org-<suite>.browser.mjs`.

Standing gates preserved: Q-004 NO-GO · Q-005 HOLD · Q-007 HOLD · M0.1-C BLOCKED · MONEY_DISABLED=true. No merge, deploy, migration or payment change.

## Test files at this commit (SHA-256, bytes)
- `apps/customer/tests/zen-org.harness.mjs` — 1fec32c7689a3f2cbb857687f0d629dce73f1b8d64696f92a25f7be29eb9bf5b, 17782 B
- `apps/customer/tests/zen-org-sales.browser.mjs` — f574f44b95ecb2e7fb9d9c69d17448c860af6b0dc6655fb3cb7abce79df81d66, 25249 B
- `apps/customer/tests/zen-org-grocery.browser.mjs` — 63f74a69dd2bcb22f6c496d767365360d96bda7d7900b83caeb965d374438105, 25563 B
- `apps/customer/tests/zen-org-store-pos.browser.mjs` — 1eaeaa0071281c895932d2bdf31aee8b571e933e781aca311a5811ee498605c2, 41326 B
- `apps/customer/tests/zen-org-hospitality.browser.mjs` — 5696a908979840afd3a07a5bf5aa93cecfdd6fd6e58faa6d8c17224b032692e0, 40691 B
