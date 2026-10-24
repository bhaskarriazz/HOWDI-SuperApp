# Targeted security and compatibility corrections — evidence (25 Oct 2026)

Local commits (not pushed): 9119853 (P0-1, P0-2), a51131a (P0-3), 9425a27 (P1-5, P1-6); P1-7 design and this file in the following docs commit.

## Results (targeted only)
| Item | Evidence |
|---|---|
| P0-1 suspended never reactivated | org-pg 32 SEC1–SEC6 6/6; school-pg 10 R5; shared guard `org-join.cjs` used by respondInvitation and addMembershipDirect |
| P0-2 recipient proof | org-pg 32 (wrong recipient, e-mail fail-closed, expired, revoked, cross-tenant, concurrent duplicate) ; school-pg 10 R1–R6 6/6; org-pg 29 11/11 |
| P0-3 account status | account-status 7/7; sr01-closeout 84; rides-driver 50; works-worker-me 19; customer-bridge 95; spark-gateway 72; k5a-pg all pass; k5b-pg 6 scripts pass (11/42/29/39/40/44); unit suites pass. Three stale fixtures/assertions that relied on fail-open were updated. See ACCOUNT-STATUS.md |
| P0-4 migration 0033 | fresh `_preview` DB: bootstrap, up to 0033, down to 0032 (policy reverts to shared-only branch), up again; policy hash identical before and after. FORCE RLS on all tenant tables (5 reference/ledger tables have none by design); app role not super/bypassrls, no CREATE on schema. org-pg 02 isolation 13/13, 19 3/3, 26 8/8, 27 8/8, 28 18/18, 29 11/11, 31 2/2; 01 17/17 and 05 4/4 on their pinned chain |
| P1-5 vendor | vendor-activation 7/7 (VA1–VA7); stage2b 08 20/20 (registration still never activates vendors) |
| P1-6 teacher | teacher-bridge 2/2 (TB1–TB7); v8-customer 02 66/66, 11 87/87, 12 35/35 |
| P1-7 invitations | INVITATION-MODEL.md (design only) |
| P1-8 preserve School/Store | school-pg all 10 files 53/53; org-pg 10-screens 8, 12-store 4, 21-shop-orders 5, all pass |

## Compatibility
Additive only. No data converted, no table dropped, no migration beyond 0033. Rollback: code revert; 0033 down verified.
Behaviour changes to note: School invitations without a bound mobile number are unclaimable until re-issued; e-mail-bound invitations fail closed; accounts with blank/NULL/DEACTIVATED/DELETION_PENDING status no longer pass former deny-lists.

## Not done / limits
- The admin decision routes (vendor application, V8 role app) are covered by unit/DB-level and wiring tests, not an end-to-end admin session.
- Vendor is not yet linked to a Store organisation; Teacher institute scope unchanged (F26).
- D8/F19 store role-count drift in org-pg 10-screens appears only with every migration pinned.

## Remaining founder decisions
F22 NULL/blank status handling (run mirror query first); F23 dual-write invitations; F24 verified e-mail channel; F25 re-issue vs bulk-bind open School invitations; F26 auto-create/link a Store organisation on vendor approval; F19 store role list; plus earlier F1–F21 unchanged. No legacy migration approved.
