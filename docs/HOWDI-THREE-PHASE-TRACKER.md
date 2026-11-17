# HOWDI — Three-phase ownership tracker

Recorded 17 November 2026; Phase 3 implementation updated 18 November 2026 (Asia/Kolkata).

Authority: founder's current instruction: Phase 1 Antigravity proceed; Phase 2 Codex Main proceed; Phase 3 CW2 (this session) proceed; keep the same tracker in Git and Drive without confusing the three owners.

This is an assignment and evidence tracker. It does not assert the other agent sessions started or completed implementation.

| Stable task ID | Phase | Owner | Scope | Current state |
| --- | --- | --- | --- | --- |
| HOWDI-PHASE-1-20261117 | 1 | Gemini Antigravity | Core customer closure: Connect, Shop, Move, Work, Learn, Account and Studio | AUTHORIZED / OWNER START NOT CONFIRMED |
| HOWDI-PHASE-2-20261117 | 2 | Codex Main | Pending/proposed reconciliation and approved visual implementation | AUTHORIZED / OWNER START NOT CONFIRMED |
| HOWDI-PHASE-3-20261117 | 3 | Codex Workspace 2 (CW2; this session) | Implementation: Spark provider, Move maps and sandbox checkout | IMPLEMENTED + TESTED CANDIDATES / PR98+99 DRAFT / GEMINI LIVE BLOCKED |

## Phase 1 — Gemini Antigravity

Next: Audit exact canonical source and missing registry IDs; start Connect + Shop gaps only within existing source leases. Return base/head SHA, approved visual references, UI/API/PostgreSQL evidence and four-width receipts.

Dependencies: Pasted historical counts unverified; protected files and backend ownership remain separate.

## Phase 2 — Codex Main

Next: Reconcile pending IDs and 180 proposal references against the live Visual Approval Ledger. Record this proceed instruction; attach exact proof IDs/deltas before changing individual approval cells or applying Zen V2 visuals.

Dependencies: No per-proof mapping in pasted text; do not blanket mark 180 unrelated proofs approved. Protected integration remains separately controlled.

## Phase 3 — Codex Workspace 2 (CW2; this session)

Implemented and tested:

- Spark text + PNG/JPEG questions: PR98 https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/98 ; head aadfcac2285fbc1c5d1bea1d3e6f2b77d3e6fc01, including original text commit 50260735. Streaming, cancellation, actual PostgreSQL persistence, explicit image sharing, bounded temporary image input, no original image persistence, accurate answer labels and session clearing.
- Move maps + sandbox checkout: PR99 https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/99 ; head 09674e488f867678b20da602f3a1a864284878c3. Geographic OSM tiles, planned OSRM road geometry/steps, pan/zoom/attribution/consent and an isolated PostgreSQL test wallet/catalogue/order history with atomic idempotent checkout. Live Shop S3 order writes remain closed.

Validation: Combined candidate: Customer build + 67 focused tests PASS. Separate actual HTTP/PostgreSQL suites, 43 existing frontend nodes, 12 Spark client nodes and all four-width browser flows PASS. Live OSM tile + actual OSRM handler smoke HTTP200 (3747.3m, 11 steps). Gemini transport/auth fixtures remain synthetic.

Combined-source verification: locally assembled the exact PR99 commit plus the two PR98 commits on base 7c85372e417de808d80ae362974319e5fa42a115. No source conflict; production build and 67 focused tests passed. This temporary verification checkout was removed; neither PR was merged into the canonical branch.

Next: Codex Main review/integrate PR98 + PR99 using exact heads. Authorized operator provisions sandbox-only tables on an approved disposable preview and verifies Gemini server-side secret/model before activation. Preserve all money, migration and release holds; do not rebuild delivered code.

Dependencies: Gemini/Google API key absent in this workspace; real Gemini request not verified. Draft PRs not merged/deployed. Checkout is synthetic only; maps provide coordinate-based planned directions, no address geocoding or live GPS/dispatch. Video/audio inputs outside this batch.

## Shared evidence and collision rules

- Use the same three task IDs in HOWDI Master Tracker / AI Task Tracker and Howdi Spark Master Tracker / 00 ACTION BOARD. Update these records rather than creating competing phase assignments.
- Drive engineering tracker: https://docs.google.com/spreadsheets/d/14bucb8m2JEgOlZTHO70sbCmSB11byHRpAxU3f22fOcs/edit
- Drive action board and visual authority: https://docs.google.com/spreadsheets/d/1-hRd8hY_gbvCVNQXOsChCiiLStbJMCFTJ_JP_f8SdZQ/edit
- Existing canonical source lane is q004/complete-move-integration; resolve its exact current head before any implementation. Main is not assumed to contain the latest integrated source. Existing branches/PRs must be preserved.
- Each implementation receipt must name stable registry IDs, exact base/head SHA, files/regions, source owner/lease, tests, UI/API/persistence evidence, visual proof and screenshots at 390/768/1280/1440 where applicable, plus remaining blockers.
- Phase assignment does not transfer backend/server.js, schema, deployment, shared shell or other protected-file custody. Codex Main remains the existing backend owner; negotiate exact file/region leases before cross-owner edits.
- MONEY_DISABLED=true; migration 0036 HOLD; no production DB mutation, real money activation, provider spending or deployment implied.
- Founder proceed authorizes these workstreams. Do not infer blanket per-screen visual approval without matching exact proof/delta records. Phase 2 records the instruction and reconciles those references.
- The pasted 758 breakdown is historical and differs from later Drive reconciliation; do not derive completion percentages or mark entries complete from it. Phase 4 enterprise scope is not assigned by this three-phase instruction.

## Phase 3 initial source finding — historical audit, superseded by PR98 implementation

Inspected backend/spark-gateway.cjs on q004/complete-move-integration; blob 124e595efc2c796b3e73a2e67d4721ddc0a48b7d. The provider registry contains only mock, status reports real_ai:false, and unknown/non-mock providers return 503 PROVIDER_UNAVAILABLE. Setting SPARK_PROVIDER alone cannot activate Gemini. This is source evidence only; no provider request, authenticated HTTP or PostgreSQL acceptance was executed. No implementation, schema or deployment change is included in this tracker update.

## Phase 3 implementation receipts — 18 November 2026

The founder resumed implementation and then requested completion of the next work. Source now exists for all three assigned workstreams at the bounded scope above; this is not acceptance of all 68 historical blocked entries or all 13 holds.

Spark receipt (16 screenshots, text + image flows): https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/cw2/phase3-spark-gemini-20261118/docs/handover/phase3-spark-gemini-20261118/README.md

Maps/checkout receipt (8 screenshots and live-provider smoke): https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/cw2/phase3-maps-sandbox-20261118/docs/handover/phase3-maps-checkout-20261118/README.md

No backend/server.js or shared-shell change. Two sandbox-only tables are supplied as a separate guarded provisioning SQL file; runtime startup performs readiness reads, not DDL. A narrow reviewed financial-route exception allows only synthetic order POSTs behind explicit non-production/database/money-disabled gates. No existing preview or production database was accessed or changed. The disposable PostgreSQL container and its test databases were stopped/removed after validation. No money moved, canonical code merged, or site deployed. Phase 1 and Phase 2 assignments are unchanged; their session execution has not been confirmed here. MONEY_DISABLED=true; migration 0036 HOLD; existing Q004/release gates remain.
