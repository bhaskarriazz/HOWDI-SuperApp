# Organisation OS — prioritized verification plan for the IMPLEMENTED-UNVERIFIED rows (Q-012 Batch 2E)

Owner: Claude Code. Date: 7 Nov 2026. Basis: `docs/inventory/HOWDI-INVENTORY.csv` (inventory of 23 Oct) read against tree `86a17a7`. Plan only: no test is written for Organisation in this batch, no source or backend contract is touched. Correction to Batch 1: the inventory holds **86** Organisation rows at IMPLEMENTED-UNVERIFIED (not 78): Org-Sales 15, Org-Hospitality 15, Org-POS 12, Org-Grocery 10, Org-Store 9, Org-HR 8, Org-Website 7, Org-Employee 5, Org-Pharmacy 3, Org-Admin 2. All of them live in `apps/customer/src/v8/zen/home/extra/{org,orgOps,orgSales,orgStore,orgHospitality,orgBatch15,orgBatch16,orgSetup,guestBooking}.jsx` and call `/api/v8/org/*`; their only test evidence today is the module-level `org-pg` suite (213 pass, 6 Nov), which proves the server, not the screens.

## Method (same as Batches 1–2)
Browser suites against the built app with every API mocked (BROWSER-MOCK), one process per width at 390/768/1280/1440, screenshots on. Each screen is checked for: the gate states (signed out · 503 `ORG_NOT_READY` · not a member · member without permission `NOT_ALLOWED` · ready), the `X-HOWDI-Space` selector header on every call, no write on read, and honest copy wherever a contract is missing. Mocked success is **never** reported as real-backend acceptance. Nothing that moves money, publishes a site or sells medicine is driven to success: those rows are asserted as refusals/Preview only.

## Priority 1 — read-only navigation, permissions and set-up states (safe; ~2 suites, ~60 checks)
| Rows | What is verified | Why first |
|---|---|---|
| OAD008 Org settings, ORG014 Service catalog (`orgOps.jsx`) | ready list from `/ops/settings`, `/ops/services`; `NOT_ALLOWED` for a member without `settings.manage`; no write on read | smallest admin surface; exercises the permission refusal path every other screen reuses |
| CFG001–CFG010 Org setup (`orgSetup.jsx`, NOT BUILT: screen only, DEP-032) | each screen renders its honest "not connected" state and sends **no** request (file has zero API calls today) | confirms nothing pretends to save before the backend exists |
| EMP006 My shifts, EMP007 My tasks, EMP011 Policies, EMP012 My documents (`orgBatch15.jsx`, `/hr2/*`) | employee read views: list, empty state, acknowledgement button present but **not** pressed | employee-side reads, low risk |
| HRM002–HRM014 (8 rows, `/hr2/*`, DEP-061) | list/empty/refusal states; "Exit requests (no settlement)" shows the no-money note | HR reads; writes left to Priority 3 |
| MED002, MED003, MED011 (`/pharmacy/*`) | catalog/detail/expiry **read** states only; every order/sale control is asserted absent or disabled (pharmacy is BLOCKED-APPROVAL) | honesty check, not a feature claim |

## Priority 2 — operational reads with the richest data shapes (~2 suites)
| Rows | What is verified |
|---|---|
| CRM001–CRM016 Sales (`orgSales.jsx`, `orgBatch16.jsx`, `/crm/*`, `/crm2/*`) | workspace report, lead list and pipeline stages, customer profile, follow-ups, territories, targets — all from mocked GETs; the capture/import/assign/stage/quote/order forms are opened and their validation shown, with **no** POST driven |
| GRO002–GRO010, GRORET1 Grocery (`/grocery/*`) | config/categories/catalog/detail/baskets/slots/orders read states; return-request list; picking/packing and delivery-confirmation screens shown in their server state, no transition posted |
| STR003–STR010, STRPO1 Store (`/store/*`, `/ops/po`, `/ops/labels`) | inward/transfer/adjust/low-stock/batches/ledger/PO read states; barcode labels render from server data |
| HOT002–HOT014, HOTHK1, HOTRS1 Hospitality (`/hospitality/*`), BOOKHOS1 guest booking (`/org/guest/*`) | availability, reservations, check-in/out and bills in **read** form (no bill is finalised, no payment recorded); menu/table/dine-in/takeaway/kitchen dashboards from mocked orders; housekeeping and room-service lists; BOOKHOS1 keeps its "New Zen V2 proposal — awaiting final visual acceptance" footer |

## Priority 3 — writes under mocked contracts (only after P1–P2 are green and reviewed)
| Rows | Write exercised against a mock, asserting the exact request body and the server-echo render |
|---|---|
| POS001–POS014 (`/pos/*`, DEP-059) | counters, open shift, new bill → add line → discount approval → **payment method selection only**; finalise/void/return are asserted to send the documented body to the mock and to render the server's answer verbatim. No claim of real settlement; MONEY_DISABLED stays true. |
| HRM writes, CRM writes, GRO slot/substitution writes, STR inward/transfer | one happy path each + one server refusal each |
| WEB002–WEB017 Website (`/web/*`, DEP-069) | create/preview/sections/pages/SEO/versions; **publishing is off** — WEB017 must say so and send no publish request |

## Out of scope for verification (listed, not scheduled)
Org-Website publishing, Org-Pharmacy sales, any HPay/payment capture, live SMS/notification delivery, custom domains. These are BLOCKED-APPROVAL in the inventory; the screens are checked only for honest refusal copy.

## Required inputs before Priority 1 starts
1. Confirmation that `apps/customer/tests/zen-org-*.browser.mjs` (new files) are reservable by Claude Code; no product file is needed.
2. The Org screen registry test (`org-screen-registry.test.mjs`, passing today) is the anchor for screen ids; any id renamed since 23 Oct must be reconciled first.
3. Decision whether CFG001–CFG010 should be verified as "honest unavailable" (current) or wait for DEP-032.

## Acceptance for each row
A row leaves IMPLEMENTED-UNVERIFIED only when: a screen-id-tagged browser check passes at all four widths, the check is independently re-run by CW2 or Claude Main, and the evidence is labelled BROWSER-MOCK (not real backend) in the inventory. Visual comparison against approved frames stays "none" until the approved assets are in the repository.
