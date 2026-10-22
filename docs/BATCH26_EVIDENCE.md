# Batch 26 evidence package (final safe integration before master consolidation)

Branch `integration/batch-c-candidate-20261021`, local only. No push, merge, deployment, payment activation or paid API call. SHA: see `git log` (the commit that adds this file).

## 1. Newly functional
| Area | What now works | Screens | Routes |
|---|---|---|---|
| Hospitality | Delivered room-service orders post **once** to the stay's open room bill record (one line per order) at delivery or check-out; final/void bills are never changed; no payment | HOTRS1 (note updated) | existing `/hospitality/orders/serve`, `/reservations/check-out`, `/reservations/bill` |
| Hospitality | Separate **housekeeper** role (`hot.housekeep`, migration 0027): sees and works housekeeping tasks only (own or unassigned), no reservations, guests, bills or orders; cannot create or assign | HOTHK1 | `/hospitality/housekeeping*` |
| Spark | Delete past chats from the chat history; cancelled-answer counter now correct on the non-streaming path | SP02 | `DELETE /spark/conversations/{code}` (existing) |
| Move | Riders and drivers see their **own** support cases and outcome | RID008 | `GET /api/v8/rides/cases` (new) |
| Admin/account | Review only (see 5) | none | none |

## 2. Tests (essential only)
Passed: org-pg 01, 05, 12, 13, 15, 16, 21, 23, 25 (25 now 7 cases incl. room-service posting and housekeeper separation); spark-gateway-pg 72/0; rides-driver-pg 50/0 (4 new checks); adm-support-access-pg 42/0; customer build; static check: 270 admin API paths, 0 unclassified by the fail-closed route policy.
Failed: none.
Skipped: admin-ui-pg (needs a built admin dist and Playwright), all other suites, visual/browser review, broad regression (as instructed).

## 3. Existing services reused
Hospitality bills/lines and `moveOrder`; Stock/ledger untouched; role-bundle and capability tables; Spark gateway, quota and SSE; rides case table; admin route policy; notify and audit chain.

## 4. Spark: exact dependencies for production AI, voice and search
- Provider adapter implementing `PROVIDERS[id].stream({history, assistant})`; today only `mock` exists and `SPARK_PROVIDER` other than `mock` answers 503 by design.
- Founder-approved provider, credentials in a secret store (none are read in code), data-processing terms, and a stated budget; quotas (`SPARK_DAILY_MESSAGE_QUOTA`, `SPARK_RATE_PER_MINUTE`) re-set from real unit cost.
- Content-safety/moderation policy and a privacy/consent contract for what leaves HOWDI (history window is 20 messages).
- Search/citations: a search provider and citation schema (API reports `web_search:false, citations:false`).
- Voice: speech-to-text/text-to-speech provider, microphone consent, retention rule, Telugu/English language support (SP03 is preview only).
- Vision for Snap (SP04): image provider, upload/retention and minors rules.
- HOWDI actions: a confirm-before-act contract per action (nothing orders, books or sends today).

## 5. Deliberately disabled or legally blocked
SOS, live location sharing, calls, tips and payouts (Move); real paid AI, voice, web search, citations, HOWDI actions (Spark); account-deletion **execution** (only the 30-day request/cancel exists), memorialisation, death reports, minors lifecycle operations; all payment, refund, reimbursement, settlement and tax; public hospitality discovery (HOT001/HOT008); cashier PIN and POS offline queue (POS002/POS012); payroll (HRM012).
Admin/account review: capability gates, staff permissions and support access were inspected and found fail-closed; no change was needed, so none was made. The one structural fact to carry forward: deletion requests are recorded but nothing executes them.

## 6. Cross-module integrations still incomplete
- Room-service charges appear only on room bills; restaurant (non-room) bills are not linked to orders for room guests.
- Restocking returned batch-tracked grocery goods is manual; POS returns of batch items require the batch to be named.
- Purchase orders do not yet suggest reorders from low-stock, and have no supplier-facing send or payment.
- Expense claims have no reimbursement path (needs payments contract) and no payroll link.
- Move: support cases have no in-app reply thread; staff replies are one resolution note.
- Spark conversations are not linked to HOWDI modules (orders, bookings) pending the action contract.
- The housekeeper role has no dedicated staff-invite label in the UI beyond the role list.
- New proposal screens (STRPO1, GRORET1, HOTHK1, HOTRS1, SH12 return form) await visual acceptance; their IDs are not Atlas IDs.
