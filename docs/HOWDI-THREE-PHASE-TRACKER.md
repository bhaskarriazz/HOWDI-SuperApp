# HOWDI — Three-phase ownership tracker

Recorded 17 November 2026; Phase 3 implementation updated 22 November 2026 (Asia/Kolkata).

Authority: founder's current instruction: Phase 1 Antigravity proceed; Phase 2 Codex Main proceed; Phase 3 CW2 (this session) proceed; keep the same tracker in Git and Drive without confusing the three owners.

This is an assignment and evidence tracker. It does not assert the other agent sessions started or completed implementation.

| Stable task ID | Phase | Owner | Scope | Current state |
| --- | --- | --- | --- | --- |
| HOWDI-PHASE-1-20261117 | 1 | Gemini Antigravity | Core customer closure: Connect, Shop, Move, Work, Learn, Account and Studio | AUTHORIZED / OWNER START NOT CONFIRMED |
| HOWDI-PHASE-2-20261117 | 2 | Codex Main | Pending/proposed reconciliation and approved visual implementation | AUTHORIZED / OWNER START NOT CONFIRMED |
| HOWDI-PHASE-3-20261117 | 3 | Codex Workspace 2 (CW2; this session) | Shop/Grocery/Seller and School/College/Institute/Learn/HOTS customer-domain consumers; additive Q-012-E Help and Company screens. No shared shell/backend custody. | R4.7 SOURCE DELIVERED / PR #108 DRAFT / GEMINI INTEGRATION PENDING |

## Phase 1 — Gemini Antigravity

Next: Audit exact canonical source and missing registry IDs; start Connect + Shop gaps only within existing source leases. Return base/head SHA, approved visual references, UI/API/PostgreSQL evidence and four-width receipts.

Dependencies: Pasted historical counts unverified; protected files and backend ownership remain separate.

## Phase 2 — Codex Main

Next: Reconcile pending IDs and 180 proposal references against the live Visual Approval Ledger. Record this proceed instruction; attach exact proof IDs/deltas before changing individual approval cells or applying Zen V2 visuals.

Dependencies: No per-proof mapping in pasted text; do not blanket mark 180 unrelated proofs approved. Protected integration remains separately controlled.

## Phase 3 — Codex Workspace 2 (CW2; this session)

Implemented and tested:

- Spark text + PNG/JPEG questions: PR98 https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/98 ; original pre-rebase head aadfcac2285fbc1c5d1bea1d3e6f2b77d3e6fc01 (latest rebased head is in live PR metadata), including original text commit 50260735. Streaming, cancellation, actual PostgreSQL persistence, explicit image sharing, bounded temporary image input, no original image persistence, accurate answer labels and session clearing.
- Move maps + sandbox checkout: PR99 https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/99 ; original pre-rebase head 09674e488f867678b20da602f3a1a864284878c3 (latest rebased head is in live PR metadata). Geographic OSM tiles, planned OSRM road geometry/steps, pan/zoom/attribution/consent and an isolated PostgreSQL test wallet/catalogue/order history with atomic idempotent checkout. Live Shop S3 order writes remain closed.

Validation: Combined candidate: Customer build + 67 focused tests PASS. Separate actual HTTP/PostgreSQL suites, 43 existing frontend nodes, 12 Spark client nodes and all four-width browser flows PASS. Live OSM tile + actual OSRM handler smoke HTTP200 (3747.3m, 11 steps). Gemini transport/auth fixtures remain synthetic.

Earlier CW2-only combined-source verification: locally assembled the exact PR99 commit plus the two PR98 commits on base 7c85372e417de808d80ae362974319e5fa42a115. No source conflict; production build and 67 focused tests passed. This temporary verification checkout was removed; neither PR was merged into the canonical branch.

Next: Codex Main review/integrate PR98 + PR99 using exact heads. Authorized operator provisions sandbox-only tables on an approved disposable preview and verifies Gemini server-side secret/model before activation. Preserve all money, migration and release holds; do not rebuild delivered code.

Dependencies: Gemini/Google API key absent in this workspace; real Gemini request not verified. Draft PRs not merged/deployed. Checkout is synthetic only; maps provide coordinate-based planned directions, no address geocoding or live GPS/dispatch. Video/audio inputs outside this batch.


## CW2 parallel-track integration preparation — 18 November 2026

The user supplied Antigravity's three-owner handoff. CW2 executed only its assigned follow-up. Both PR branches rebased cleanly on observed canonical 4912095350ff51014285ca66366002d42958e466; this tracking-only update is included in the final rebase target. Exact published PR heads/base are recorded in live PR metadata and the two Drive Phase3 rows; no stale original head above should be used as the current rebase tip.

Combined canonical + full Antigravity branch d96207258ead6bfa3721c824026aa9d20176d4e7 + CW2 source builds without a source conflict. Build main-ccyH3-8o.js is 2,162,183 bytes; SHA256 137ec0ec7a2dec3dfe9b5840f5591fa354ccc6f714724c6deb5aa5344aecfa19. Verified assembled tree 05e80cd1a11c433360b59cf6ce7f38860bf0b36c; 125 targeted tests PASS, 0 fail/skip. The verification tree/base precede documentation-only receipt/tracker commits; those do not alter runtime source. Codex Batch2 e5a394a was not integrated by CW2; its four-way integration/full suite belongs to Codex Main.

Real ZenHost/ZenMove M01–M12 browser contract: 12/12 PASS with synthetic auth/data/tiles/routes. Two PR99-only wrapper defects were corrected: keep Change pickup available before map consent; preserve M08's unavailable status illustration. Antigravity screen files were not edited.

Interface limits remain explicit: manual latitude,longitude strings route correctly as [longitude,latitude]; ordinary address text is not a coordinate source; M11 passes a blank driver origin; pan/zoom emits no pickup-selection callback; legacy dotted/pill/pillPos overlays are not reproduced by the geographic renderer. Universal geocoded/live-GPS compatibility is not claimed.

Ancestry correction for Codex Main: d962072 is an empty commit with parent 409f0f4a512184b1a1aee1c9a236dbefabab3ba2; no Move files differ between observed canonical and Antigravity's branch. Integrating only that empty head does not bring earlier branch changes. Preserve full verified branch ancestry or the complete source-owner-approved commit set.

Gemini provisioning is BLOCKED, not complete: no configured Gemini/Google key, exact model, selected approved preview/GCP project, secret binding or outbound cloud identity is available. An asynchronous question requests the approved target/project/binding without asking the user to paste a key. PR98 now includes backend/tests/spark-gemini-live.cjs with explicit preview/authorization/model/key gates and redaction tests. Dry execution returns LIVE_VERIFICATION_GATED with no provider call. Live model: not configured. Gemini response: none.

Follow-up receipt and exact build/interface evidence: https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/cw2/phase3-maps-sandbox-20261118/docs/handover/cw2-integration-prep-20261118/README.md

No merge/deployment, server.js edit, migration/payment-route/ownership-file change or existing-database mutation was performed in this follow-up. Source integration authority remains Codex Main; MONEY_DISABLED=true; 0036 HOLD.

### CW2 security correction — 18 November 2026

Coordinator reports PR98/99 integrated at `codex/phase-integration-20261118` `7267026`. CW2 has now tightened the runtime gate and sandbox-only provisioning SQL: explicitly reject `howdi_b0_preview` and `howdi_b0_runtime`; accept only `howdi_disposable_preview`, `howdi_sandbox_preview` or `howdi_disposable_*` (nonempty lowercase ASCII alphanumeric/underscore suffix). This follow-up is on PR99's source branch for Main to apply; the integration branch was not changed here.

Fresh disposable PostgreSQL 16 database `howdi_disposable_cw2_gate_20261118`: 24 tests PASS, zero failures/skips. Both services stop on protected names before schema access; actual SQL execution outside the allowlist rejects before DDL and leaves zero sandbox tables. No protected database connection. Receipt and raw logs: [CW2 disposable gate correction](handover/cw2-disposable-gate-20261118/README.md). Phase 1/2 ownership and remaining Gemini configuration blocker are unchanged.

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

## CW2 reassignment and implementation — 19 November 2026

Founder reassigned CW2 to exclusive Shop/Learn implementation, with Gemini Antigravity owning shared Customer UI, final integration and hosting. Historical evidence above is retained; older Codex Main release-ownership notes do not override this current directive. Phase 1/2 task rows were not edited.

Base `bd38da4557842349314f056aa0f7f44d08984680` matches the observed main/canonical/integration candidate. Implemented SH03/SH04 authenticated cart mutation persistence, readback/reconciliation and full-reload deletion protection; L04 completed-course/no-certificate navigation; L05 lesson-bound practice evidence with pending-read/session fencing; LNX01 doubt history retry. Existing catalogue, wishlist, onboarding and teacher authoring are preserved. Five Shop/Learn production files changed, no shared UI/backend/schema/hosting edit.

Basic checks: 19 Node runner entries PASS, 10 mounted browser scenarios PASS, zero failures/skips/page errors; Customer production build PASS. Browser API responses are explicit synthetic fixtures, not hosted/PG acceptance. [Exact files, evidence and Gemini dependency](handover/cw2-shop-learn-20261119/README.md). Pushed source SHA is recorded in the PR and matching Drive task rows. Money and migration holds remain.

## CW2 Shop, seller and Learn domain completion — 20 November 2026

CW2's PR #100/#101 source deliveries are preserved; Revision 3 keeps the broader CW2 assignment open and lists NEXT-W01, W02, W04, W06, W08 and W09. The checkout client honors Codex PR #102's feature-gated synthetic COD contract, but the backend must be co-deployed for the `payment_method` receipt field and disposable schema preparation/host activation remains separate. PR #102's actual diff is 20 files with zero Customer files; a normal three-way merge does not overwrite PR #101. The exact scope, build evidence and API dependencies are in [the handoff](handover/cw2-domain-completion-20261120/README.md). No new product-test/browser campaign; team acceptance follows hosting. Gemini owns final integration and hosting. Razorpay/Cashfree, vendor/institution writes, placement and paid-course workflows remain incomplete. CW2 made no backend, schema, migration, shared-shell, real-money or deployment change.

P0 handoff source `release/beta-integration-rev3` includes the CW2 PR #101 domain delivery through `6f7fb12`. Preserve the pushed follow-up `84c4e1ed6974f88e8cdf8d87bda251e149e84183` as well: it resolves staff Grocery substitute display, return review, physical receipt and eligible restocking. Commit `6f06fa8` adds the isolated typed Shop product/order selector for Gemini's one Connect tray. The CW2 provider checkout continuation now consumes Codex PR #102's `provider-orders` contract with separate SCP identities, capability gating, SDK launches, server verification/readback, and no automatic retry after uncertain outcomes; the older SCX wallet/COD path stays separate. Customer production build passes after these changes; no P0 test/browser campaign was run. Gemini owns final Connect tray integration and hosting. Order-card server projection, Codex's two adapter corrections, provider schema/configuration and the broader W01/W02/W04/W06/W08/W09 assignment remain open.

Revision 4.2 adds CW2 correction R42-CW2-01: `providerCheckoutIntent.mjs` keeps a frozen provider request identity and opaque order code in account-scoped local storage; `ShopSandboxCheckout.jsx` resumes the server order after remount, separates historical receipts from the active provider transaction, and restricts reset actions to their own wallet/provider intent. `howdiAccountCache.js` clears this pointer on account switch/sign-out. Customer production build passes; no payment or product/browser campaign was run. Source is on PR #103 for Gemini integration/hosting; the ordinary bag contract and broader CW2 assignments remain separate and open.

## CW2 final domain completion continuation — 22 November 2026

CW2 continued implementation from the observed release head `dabdff6014d30a2a5fa4722e601903df2cfaa52e` on isolated branch `cw2/final-domain-completion-20261122`; the current pushed head is recorded in draft handoff PR #108 and both Drive tracker rows. PR: https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/108. Gemini alone integrates and hosts.

New customer source paths:

- School setup / CA09 — capability-gated class-teacher and subject-teacher assignment through existing selected-school APIs; handles are loaded only from active members in that school.
- School records / INS007 — opens a selected-school student record with guardian name, relation and link status; omits guardian contact information and invitation codes.
- Q-012-E / EXT-0115–EXT-0121 — additive Help Center, sourced versioned FAQ, local deterministic guided FAQ assistant, Privacy draft, About, Careers and Contact. Proposed routes remain unmounted; no shared `App.jsx` or route edit. Contact validation always reports not sent/stored without an approved inquiry endpoint.
- Source receipt: [HOWDI-CW2-FINAL-DOMAIN-COMPLETION-20261122](handover/HOWDI-CW2-FINAL-DOMAIN-COMPLETION-20261122.md). Q-012-E issue #72 was updated with exact IDs and results; Codex contract request was posted on issue #64.

Validation on this source: `tests/howdi-school-education-complete.test.mjs` 10/10 PASS; `tests/q012-e-help-company.test.mjs` 4/4 PASS; Customer production build PASS (413 modules; existing >500 kB chunk advisory); `git diff --check` PASS. A temporary visual preview was attempted, but the desktop browser bridge failed to initialize and headless Chromium timed out; no screenshots were produced. Hosted visual acceptance at 390/768/1280/1440 remains pending.

Dependencies: HOTS durable jobs, media review/assignment and learner playback still need Codex contracts and Copilot Studio integration; school certificates/hall tickets/transfer-exit/transport/scholarship/document/cancellation-refund/admission-number correction APIs were absent; contact intake awaits a secure acknowledged server contract; Privacy and company contact details need legal/founder approval. Earlier PR #100/#101 Shop/Grocery/Seller/Learn source is already in the current release and was not duplicated. No new backend/schema/migration/shared shell/payment/deployment work. `MONEY_DISABLED=true`; migration `0036` stays HOLD. PR #108 is source only, not merged/hosted.

Drive Phase 3 tracker row was reconciled in HOWDI Master Tracker / AI Task Tracker row 472 and Howdi Spark Master Tracker / 00 ACTION BOARD row 59. Phase 1 and Phase 2 task rows were not changed.

## R4.8 founder visual/domain implementation continuation — 22 November 2026

Founder authorized source design for pending/partial screen families while keeping Gemini as the final integrator/host. CW2 rebased the preserved draft PR #108 onto current release `dc36f7d885674bd2484e49372ddf7d1baf0d890b` and pushed branch `cw2/final-domain-completion-20261122`; current pushed head is recorded on PR #108 and both Drive tracker rows.

New R4.8 work: `CFG001–CFG010` now have a local organisation setup planner that carries its draft only through screen navigation and disables publishing; `EDU020` now has school certificate request preview and clear document/review/issued/history states while all unsupported writes and downloads remain disabled. Existing CA09, INS007 and EXT-0115–0121 source stays intact. The exact screen/source/API/test/Gemini map is [HOWDI-R48-CW2-VISUAL-DOMAIN-COMPLETION-20261122](handover/HOWDI-R48-CW2-VISUAL-DOMAIN-COMPLETION-20261122.md).

Focused School + organisation tests: 15/15 pass. Customer build: pass (414 modules; existing large-chunk advisory). `git diff --check`: pass. No responsive screenshots: earlier browser bridge initialization and headless Chromium preview failed; visual evidence remains pending. PR #108 remains draft/open, not merged or hosted. Gemini mounts Help/Company exports; CFG, EDU020 and INS006 retain their existing registries. No backend/API, data, migration, money, shared shell, deployment, or acceptance claim.

This does not complete the whole R4.8 queue. HOTS media/job/review/assignment contracts, Learn and Shop/Grocery/Seller gaps, broader school operations, CRM/HR/POS/website and family/account lifecycle work remain open and should be continued from the register without replaying released implementations. No API should be invented for certificate issuance, transport dispatch, Contact intake, or configuration persistence/publish.
