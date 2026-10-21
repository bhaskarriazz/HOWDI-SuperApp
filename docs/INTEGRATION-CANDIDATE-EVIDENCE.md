# Integration candidate — final evidence summary

Branch `integration/batch-c-candidate-20261021` (local only; nothing pushed, merged, deployed or activated).
Base: Batch C line (`2a7a651`) + Shop S3 closure (merge `65883a3`) + School OS (merge `de796e8`) + integration-prep fixes.

## Passing (real PostgreSQL, real `backend/server.js`, synthetic users)
| Area | Suite | Result |
|---|---|---|
| ADM-S0 | adm-s0-pg (re-runnable; seed cleanup fixed) | 68/68 |
| Shop S3 closure | s3-closure-gate (unit 18, profile 14, 06 legacy order 14, 07 entry points 25, 09 extended 13, 08 Vibes authz 34) | all pass |
| Learn / My HOWDI / Shop catalogue closure | v8-customer-pg 01–05 | 138 / 64 / 91 / 110 / 24 |
| Connect | connect-messaging-pg 73 · creator-insights 14 · integration-prep (creator-dashboard cross-user, ledger) 25 | pass |
| Work | works-worker-me-pg | 19/19 |
| Move | rides-driver-pg | 34/34 |
| Spark | spark-gateway-pg 50 · SP02 browser 18/18 at 390 & 1280 | pass |
| Default-posture gates | integration-prep-pg/gates.cjs (S3, HPay, ADM-S0, School default-off, Spark mock-only, Quick Start opt-in, cross-user) | 32/32 |
| Organisation OS | org-pg | 71 pass, 5 skipped (CI-workflow tests, not adopted here) |
| School OS | school-pg 42/42 · real-chain E2E | 33/33 |
| Navigation | howdi-nav-freeze, zen-routes + Zen logic tests | pass |
| Zen states browser | zen-states.browser.mjs @390 | 44/44 (244 s) |

## Findings during finalization
* **Genuine (mine, fixed):** the ledger migration also ran in the Learn/My HOWDI preview, breaking their "no money tables" tests (v8c 02/03/04).
  Now created only where the Works sandbox money switch is on. Re-verified green.
* **Harness, not product:** zen-states.browser.mjs "timed out" because two widths at ~5.5 s per check exceed a 500 s limit; one width passes 44/44.
* **Obsolete assertions (replaced):** SP02 birthday plan / R05 / R06 entry points; now in zen-spark-sp02.browser.mjs.
* **Ordering, not product:** the School E2E needs a freshly migrated database; running the Organisation suite first resets it.

## Not verified / not run
zen-states.browser.mjs at 1280 (not re-run by instruction); School UI mock suite (apps/customer/tests/zen/school-ui.mjs); any production-like environment.

## Disabled / unchanged by design
Quick Start is opt-in (nothing launches Q01); School OS answers 503 ORG_NOT_READY unless an org DB exists and `HOWDI_ORG_ACTIVE_KINDS=school`;
Admin recovered frontend not integrated; HPay v8 503; payouts, live payments and real AI off (Spark mock only); Works/Move/Learn preview-gated.

## Unresolved blockers and founder approvals required
1. Ledger duplicate `txn_code` policy — BLOCKED (docs/migrations/REQUIRED-howdi_v8_ledger.md); no records deleted, no settlement enabled.
2. Close/supersede `origin/claude/sec-c1-vibe-admin-auth` (superseded for this candidate; not touched).
3. School OS activation: org database, roles, `HOWDI_ORG_ACTIVE_KINDS=school`, pilot go/no-go (open items in docs/school/LAUNCH-READINESS.md).
4. Payments/payouts/driver earnings contract and provider; real-AI provider, key policy and cost accounting.
5. Quick Start auto-launch decision; Batch D Admin integration (authorization controls first).
6. Missing backends: Learn submissions API, Vibe tagging, voice notes, group unread counts, School public apply/timetable.
7. Any push/merge/deployment of this candidate.
