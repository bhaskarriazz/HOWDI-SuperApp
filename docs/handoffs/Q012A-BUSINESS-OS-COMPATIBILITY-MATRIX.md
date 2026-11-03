# Q-012A — Business OS compatibility matrix

Branch `claude/q012a-site-studio`. Sources read, not run against a real database:
- Backend on this branch: `backend/org/*.cjs` and `backend/migrations/*.up.sql` at Codex `136167f`.
- Branch capability: Codex `cbe509b` (`origin/codex/q012c-org-branches-capability`), not merged here.
- Frontend: `apps/customer/src/v8/zen/home/extra/{orgStore,orgSales,orgBatch16,orgWork,orgScope,org}.jsx` at this commit.

Evidence is contract-double and browser-harness only (`apps/customer/tests/browser/business-os-q012a/`). It is not authenticated HTTP,
PostgreSQL, RLS or financial acceptance. Route coverage is not product acceptance.

## 1. Roles as the migrations seed them

| Capability | owner | manager | sales | catalog | packing | Source |
|---|---|---|---|---|---|---|
| crm.view / crm.manage | ✓ | ✓ | – | – | – | 0010 |
| crm.sell | ✓ | ✓ | ✓ | – | – | 0010 |
| pos.view / sell / manage / approve | ✓ | ✓ | – | – | – | 0009 |
| stock.view | ✓ | ✓ | – | ✓ | ✓ | 0008 |
| stock.manage | ✓ | ✓ | – | – | – | 0008 |
| structure.view | ✓ | ✓ | – | – | – | 0007 |
| structure.manage | ✓ | – | – | – | – | 0007 |
| members.view | ✓ | ✓ | – | – | – | 0003 |

There is no "seller" or "cashier" role. Only owner and manager can sell in POS, and both hold `pos.approve`. A cashier is stopped
from voiding, returning or approving a discount on their own bill by the backend's own-bill rule (403 `SELF_APPROVAL`).

**Fixture correction (this commit):** the harness previously had a "seller" role with `crm.sell`, `stock.view` and `pos.sell`, which no
seeded role has. It now uses the seeded grants: account 404 is `sales`, 606 is `manager`, 707 is `catalog`. POS cashier flows run as
the manager, read-only stock checks as catalog, and cashier limits assert `SELF_APPROVAL`.

## 2. Backend contracts and frontend callers

| Area | Contract (module map) | Screen | Harness suite |
|---|---|---|---|
| CRM | org-crm `GET` leads, lead, followups, customers, quotes, quote, orders, report; `POST` leads, leads/import, assign, stage, activity, convert, followups, followups/close, customers, quotes, quotes/status, orders, orders/cancel | CRM001–CRM012, CRM016 | run, run-catalog |
| CRM2 | org-crm2 `GET` territories, targets, territory-report, report; `POST` territories, territories/close, seller, route, targets, targets/cancel | CRM013, CRM014, CRM016 | run-crm2, run-catalog |
| POS | org-pos counters, assignments, my-counters, shift, shift/open, shift/close, shifts, lookup, bill, bills, batches, discounts, summary, bill/new, line, line/remove, hold, discount, discount/decide, finalise, abandon, void, return | POS001, POS003–POS011, POS013, POS014 | run-store-pos, run-pos-bills, run-pos-abandon, run-scope |
| Store | org-store items, items/archive, suppliers, stock, low, ledger, batches, reorder, inward, transfer, adjust | STR002–STR008, STR010 | run-store-pos, run-store-mutations, run-catalog |
| Branches | org-hr via routes-v8 `GET /org/branches` (+ `can_manage` in cbe509b), `POST /org/branches`, `/close` | STR001, ORG006, OAD003 | run-branches, run-scope |
| Grocery | org-grocery config … orders/cancel | GRO002–GRO010 | run |
| Grocery returns | org-grocery returns, returns/detail, decide, receive, restock | GRORET1 in `orgOps.jsx` (not Q-012A) | not covered here |

Not built and with no backend contract: POS002 cashier PIN, POS012 offline queue, CRM015 commission. These remain "not available".

**Correction (3 Nov 2026):** STR009 barcode labels is built, not unavailable. It is `orgOps.jsx` `Labels` (outside Q-012A ownership),
reading `GET /api/v8/org/ops/labels` (`org-ops.cjs` `labels()`, `stock.view` or `stock.manage`, active items only) on this branch's
backend. It draws Code 128 on the device and prints with the browser. No Q-012A browser suite covers it.

## 3. What each role sees in the new workflows

| Workflow | owner | manager | sales (404) | catalog (707) |
|---|---|---|---|---|
| STR002 Items list | shown | shown | read refused in words | shown |
| STR002 Archive | works | works | (no list) | shown, **refused by server in words** |
| CRM010 quotation lines | any quotation | any quotation | only quotations on own leads (others: not listed, direct request 404) | CRM read refused |
| CRM016 period report | shown | shown | refused in words | refused in words |
| POS004 cancel bill / discount | works (own bill) | works (own bill) | POS refused | POS refused |
| STR001 branch management | shown (`can_manage` true) | list only (`can_manage` false) | read refused | read refused |

## 4. Account and organisation switching

| Mechanism | Where | Evidence |
|---|---|---|
| `useGet` result keyed by account, organisation and path; a different key renders loading synchronously | `org.jsx` (`69f567c`) | run-scope render probe: 0 stale renders (3 on `ce8de95`) |
| Screens remount per account and organisation (`scoped`) | Store/POS, CRM, Batch-16 via `orgScope.jsx` | run-scope 45/45, run-crm-scope 23/23 (15/23 on the previous CRM files) |
| ORG001 remounts per account | `orgBatch16.jsx` | run-crm-scope (typed code and "Request sent." never cross) |
| POS bill pointer scoped, late responses dropped, cleared on account boundary | `orgStore.jsx`, `howdiAccountCache.js` | run-scope (177 leaking frames on `ce8de95`, 0 now) |

## 5. Archived items

- `archiveItem` sets `status = 'archived'` (stock.manage). There is no un-archive route, so the UI asks for confirmation.
- `org-pos.cjs` lookup and bill line use `status = 'active'` only. The item disappears from POS search and the server refuses to add it.
- Stock history stays: the ledger and stock rows are not deleted.
- Evidence: run-catalog (search "No items match", bill line 404, active item still sells).

## 6. Quotation access

- `quoteDetail` → `quoteRow` → `leadRow`: a caller without `crm.view`/`crm.manage` who is not assigned the lead gets 404, the same as a
  missing lead. The list applies the same rule.
- Evidence: run-catalog (sales sees Q1 on own lead; owner-assigned quotation not listed, direct request 404).

## 7. Sales-report data

- `/crm/report` (CRM016 summary) and `/crm2/report` (period) need `crm.view` or `crm.manage`.
- The route layer replaces every `*_user_id` with `*_handle`, so no internal id reaches the screen; the screen shows `@handle`.
- Money totals are `bigint` (text from `pg`) and are converted before formatting.
- Evidence: run-catalog (no `user_id` or numeric account ids in the rendered report).

## 8. Unresolved server-authoritative capability dependencies

| Need | Status | Effect now |
|---|---|---|
| Caller capabilities per organisation (request: `Q012A-CAPABILITY-CONTRACT-REQUEST.md`) | Not delivered | Write controls (including STR002 Archive) are shown to every role and refused by the server in words. Not inferred from role labels. |
| `can_manage` on branches | Delivered on `cbe509b`, **not on this branch's backend (`136167f`)** | Until integrated, the real backend sends no `can_manage`, so branch management is hidden for everyone (fail-closed). |
| Real backend run of all of the above | Not done | Harness evidence only. |
| Codex commits between `136167f` and `cbe509b` (including `c50e91d` strict CRM calendar dates, `9e8fa29` strict HR dates) | Not on this branch | CRM014 and CRM016 send dates from date inputs (always real calendar dates) and check the shape; a re-run against `cbe509b` or later is needed when integrated. |
