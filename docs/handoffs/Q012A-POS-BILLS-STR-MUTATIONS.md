# Q-012A | POS bill-state and STR005/006 verification

Scope: POS004–POS011 bill flows and STR005/STR006 mutations in `orgStore.jsx`. Evidence is **contract double** only. No live backend, no PostgreSQL, no tenant-RLS and no authenticated HTTP check was run.

## Backend contract read (before implementation)
- `backend/org/org-pos.cjs`: bill lifecycle (`newBill`, `addLine`, `removeLine`, `holdBill`, `requestDiscount`, `decideDiscount`, `finalise`, `abandon`, `voidBill`, `recordReturn`), `batches`, `lookup`, `getBill`, `listBills`, `pendingDiscounts`, `dailySummary`. Shifts are per cashier (`user_id`).
- `backend/org/org-store.cjs`: `stockTransfer`, `stockAdjust`.
- Source: `origin/claude/q012a-site-studio:backend/org/`. Not independently compared with the Codex c3 lineage.

## Results (contract double)
| Runner | Result | Screens |
|---|---|---|
| `run-pos-bills.mjs` | 37/37 | POS004–POS011 (behaviour); POS005 search |
| `run-store-mutations.mjs` | 19/19 | STR005, STR006, STR010 ledger |
| `run-store-pos.mjs` (regression) | 41/41 | STR002–STR010, POS001/003/013/014 |
| `run.mjs` CRM (regression) | 52/52 | CRM001–CRM016 |
| Studio `run` / `run-a4` / `run-a5` | 47/47, 24/24, 25/25 | unchanged |
| Unit (site-studio) | 35/35 | unchanged |
| Customer build | exit 0 | — |

Authorisation checked through the real UI: a cashier (`pos.sell`) can open a shift, ring up, hold, resume, finalise and view receipts, and is refused void and return with `NOT_ALLOWED` shown in words. An approver (`pos.approve`) approves discounts, records returns and voids. Self-approval, void with returns, returns above the sold quantity, and zero-stock finalisation are each refused with the server's codes.

## Defects found and fixed in this batch
1. **Open bill pointer crossed accounts.** `orgStore.jsx` kept the open bill number in a module variable. After an account switch the next screen could send the previous account's bill number. Now the pointer is bound to account and organisation and cleared on change (`bindBill`). Verified: no request by another account names the cashier's bill (requests = 0).
2. **Open drafts were unreachable after a switch.** The cashier's draft survived on the server but was not offered on New sale. New sale now lists the cashier's own draft bills (`bills?status=draft`) with Continue.

## Not verified (explicit)
- Real-backend behaviour of any POS or STR route.
- PostgreSQL stock arithmetic, batch expiry edge cases at the database level, and concurrent sales (the double is single-threaded).
- Receipt printing, tender reconciliation, refunds (none are issued by design), and the shift cash variance rules beyond the single closed-shift case.
- Batch-tracked returns (the batch return path is in the double but not exercised by a test).
- POS PIN (POS002) and offline queue (POS012): not built; no backend contract.

## Shared files
None changed in this batch. `orgStore.jsx` is a Q-012A-owned Business OS module. `App.jsx`, `ZenHost.jsx`, `ZenKit.jsx`, global routes, R1 account-boundary code, and the CW2 Help/Trust screens were not touched.
