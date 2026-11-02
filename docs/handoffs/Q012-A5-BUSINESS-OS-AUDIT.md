# Q-012-A5 — Business OS frontend audit (ORG, CRM, HRM, EMP, POS, STR)

Branch `claude/q012a-site-studio`. Audit against source, not against the Build Matrix (its "NOT AUDITED" rows are stale).
Method: each ID was checked for a LIVE declaration in `apps/customer/src/v8/zen/home/extra/*.jsx`, a screen frame in those modules,
and a backend route in `backend/org/`. "Pending" means the source states the screen is not built and no backend contract exists.

## Source-live (declared LIVE or framed in the branch)
Not re-run in A5 except where noted. Module owners' tests remain the evidence.

- ORG: 001 (discovery, Mine), 002–005 (`orgRegister.jsx`: registration, type, identity, profile), 006 + OAD003 (`orgWork.jsx` Branches), 007 (Departments), 008/011/017 (`org.jsx`), 009/010 (LIVE), 014/015 (`orgOps.jsx`), 012 (workspace switch = G24 shell, per `org.jsx` note).
- CRM: 001–012 and 016 (`orgSales.jsx`), 013–014 (`orgBatch16.jsx`).
- HRM: 001 (`orgOps.jsx`), 002, 005–008, 010, 013, 014 (`orgBatch15.jsx`), 009, 011 (`orgWork.jsx`).
- EMP: 001 (`orgOps.jsx`), 002–005 (`orgWork.jsx`), 006, 007, 011, 012 (`orgBatch15.jsx`), 008 (`orgOps.jsx`).
- POS: 001, 003–011, 013, 014 (`orgStore.jsx`).
- STR: 002–008, 010 (`orgStore.jsx`), 009 (`orgOps.jsx`).

## Built in this increment
- **STR-001 Branches**: `orgWork.jsx` `STR001` frame over the existing Branches body (`GET /api/v8/org/branches`, close/add). Browser check: lists "Main shop" from the contract fixture (`run-a5`).

## Honest pending (source says not built; no backend contract for the function)
- CRM-015 commission dashboard: no commission data or rules in the backend (only comments).
- HRM-003 career listings and HRM-004 public candidate application: `org-hr2` candidates are internal staff only; no public careers contract.
- HRM-012 payroll summary and EMP-009 / EMP-010 payslips: no payroll or payslip route in `org-hr2`/`org-hr`.
- POS-002 cashier PIN sign-in: no PIN sign-in route in `org-pos`.
- POS-012 offline queue: no server contract; a browser queue would need storage the app does not allow.
- ORG-013 organisation directory and ORG-001 discovery: finding other organisations is not available; the screen says so.
- ORG-016 subscription and billing, ORG-018 closure: pending states in `org.jsx`; billing is not activated.

## Requirements for Codex Main (to unblock the pending items)
1. Payroll: read-only employee payslip list and detail with an audit event per view; admin payroll summary. Money fields must follow the approved financial rules.
2. Public careers: published requisition list and anonymous application intake with consent, rate limit and no internal fields.
3. POS: cashier PIN sign-in route (hashed PIN, lockout after failed attempts, audit).
4. Commission: rules and accrual records; no payout until approved.
5. Offline queue: an idempotent batch-submit contract with server-side de-duplication keys, so a client queue can replay safely.
