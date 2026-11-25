# HOWDI — PENDING INTEGRATION & HANDOFF REGISTER
**Last Updated:** 26 November 2026 (CW2 My HOWDI integrated candidate and authenticated check receipt)  
**Integration Authority:** Gemini Antigravity  
**Accepted Candidate Baseline:** `integrate/role-application-guard-20261126`  
**HEAD Commit:** `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c`  
**Overall Release Status:** **STRICT NO-GO** (Release holds enforced)

---

## 1. Verified Integration Baseline Summary

* **Branch:** `integrate/role-application-guard-20261126` (HEAD: `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c`)
* **Base Reconciliation Checkpoint:** `42d70009a9cccb0c5616879ac7000118f337a685` on `origin/reconcile/isolated-reconciliation-20261126`
* **Codex Role-Security Status:** 4 role-security corrections reconciled and locked:
  1. Generic Role Center `POST /apply` closed $\rightarrow$ explicit 409 redirect flow.
  2. Teacher approval + active-grant conjunctive gate (`teacherRoleCenterStatus`).
  3. Customer-facing public capability allowlist (internal staff roles `ADMIN`, `FINANCE`, `CUSTOMER_SUPPORT` filtered).
  4. Active-only onboarding capability reporting (`ur.role_status = 'ACTIVE'`).
* **Runtime Verification:** 11/11 live role-guard checks pass, 52/52 browser/API checks pass, 38/38 contract tests pass, 100% clean production build.
* **Dormant Modules:** 13 unmounted modules remain unpruned per Founder instruction with zero execution paths.

---

## 2. Pending Handoff Tracks

| Track ID | Program / Workstream | Owner | Baseline / Prerequisite | Current Status & Action Required |
| :---: | :--- | :---: | :--- | :--- |
| **TRK-01** | **Global My HOWDI Functionality** | **CW2 implementation; Antigravity integration** | CW2 `4921a94a24a8b467b9e1fa537552eda48214e1b4`; integrated candidate `integrate/cw2-global-myhowdi-20261126` @ `131651d4ccb61b8e6bb81e81cd554a03c898ea1c`, one commit after role baseline `144b9d78` | **INTEGRATED IN ISOLATED CANDIDATE, NOT RELEASE-READY.** GitHub confirms source/docs/evidence committed (30 files). Antigravity reports 35/35 authenticated disposable-backend checks, 24/24 browser fixture, 21/21 routes, 17/17 role tests and successful customer build; tests not independently rerun. Exact 305-row register remains: 91 PARTIAL, 81 BLOCKED_BACKEND, 85 IMPLEMENTED_UNVERIFIED, 43 MISSING, 3 BLOCKED_PROVIDER, 2 BLOCKED_APPROVAL, 0 VERIFIED_WORKING. CW2 retains scoped missing/partial frontend; Codex domain-dependent backend contracts; production NO-GO. |
| **TRK-02** | **20X Role Lifecycle Acceptance** | **Codex Main** | Role application policies & verification pipelines | **RUNTIME ACCEPTANCE OPEN.** Generic entry and role guard accepted in isolated integration; Vendor/Worker/Teacher and organisation full role lifecycles require domain-backed tests. Rider capability and Institute/Startup ownership decisions remain open. |
| **TRK-03** | **Razorpay / Cashfree / HOWDI Turbo Sandbox** | **Codex Main; Antigravity future integration** | Published `codex/hpay-razorpay-cashfree-sandbox-20261126` @ `0147b294460b6af7d83b8a2ab00d6a3d6146fcfa`, 3 commits ahead of role branch `3d1c1ea6`; five changed files | **SOURCE PUBLISHED; PROVIDER/DB ACCEPTANCE BLOCKED.** 16/16 mocked adapter tests reported passing; zero provider HTTP, disposable DB or authenticated E2E runs. SQL explicitly NOT READY: table-wide SELECT/INSERT and no RLS. Require reviewed FORCE RLS/actor-bound policy, event ownership, least-privilege grants, exact fresh disposable PG owner approval, test secrets and isolated HTTPS webhook host. Razorpay lost-order-response, provider cancellation, Turbo, settlements and payouts unresolved; `MONEY_DISABLED=true`. |
| **TRK-04** | **School Program Governance** | **Independent** | PR #137 | **HELD.** Kept strictly independent and unmerged pending separate Founder review. |
| **TRK-05** | **Hosting & Release Governance** | **Founder / Joint** | Final security audit & release criteria | **STRICT NO-GO.** Operating on disposable PG16 (`55439`). No production migrations, no protected merges, live payment disabled. |
| **TRK-06** | **Spark Music V1** | **CW2 implementation; Gemini Web architecture; Antigravity future integration** | `HOWDI-SPARK-MUSIC-01` Gemini Web proposal; GitHub Copilot blocked by unmounted repository and removed from task | **REASSIGNED TO CW2; NOT YET IMPLEMENTED.** Must use separate worktree/branch, verify baseline and existing Spark code, keep My HOWDI acceptance commitments, implement licensed/rights-cleared creator audio plus compliant official YouTube embeds only. No Metrolist source copying, unofficial InnerTube, paid activation, migrations or protected shared-file edits. |

---

## 3. Active Release Holds & Boundaries

1. **`MONEY_DISABLED = true`** — Enforced globally across backend and client runtime.
2. **Zero Migrations** — No schema alterations or migrations applied to production databases.
3. **Protected Merges Blocked** — All work isolated to review/integration candidate branches.
4. **No Live Payments** — Gateways held in sandbox/mock modes until Codex provider package is received.
5. **Publication Visibility** — Public reads strictly require committed `PUBLISHED` status.
6. **Feature Holds** — Social History, Celebrate Today, and Community Events remain held per owner contracts.

---

## 4. Latest Owner Receipts and Next Acceptance Gates

- **CW2 / TRK-01:** Source is published at `4921a94a24a8b467b9e1fa537552eda48214e1b4`. CW2 branch diverges from accepted Antigravity candidate `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c`; integration must be selective, not whole-file replacement. Synthetic fixture acceptance is not authenticated PostgreSQL acceptance.
- **Codex / TRK-03:** Published branch `codex/hpay-razorpay-cashfree-sandbox-20261126` HEAD `0147b294460b6af7d83b8a2ab00d6a3d6146fcfa`, GitHub comparison confirms three incremental commits and five files. Focused secret scan and 16/16 mocked tests are **agent-reported**, not an independent full scan or provider-backed acceptance. **SQL NOT EXECUTABLE** until reviewed row-level isolation, protected actor context, event-row user binding, exact disposable database authority, permissions and rollback. Do not provision real/live secrets, run DDL, mount financial routes or activate payments. Test-only credentials require protected secret store, not Git/chat.
- **CW2 / TRK-06:** GitHub Copilot's inaccessible worktree is a tool-access blocker; it is not an implementation defect. CW2 takes ownership on an isolated branch after confirming repository access and protecting its Global My HOWDI work.
- **Founder decisions pending:** Rider/Move capability and Institute/Startup application activation rules; music content-rights and selected provider approvals; financial database, merchant product permissions and live payment release remain separate gates.
- **Documentation governance:** This register is maintained only on the dedicated documentation tracking branch. Do not update accepted integration SHA or merge this documentation into release branches without explicit review.

## 5. TRK-03 Required Next Receipt

Codex to deliver a revised fail-closed SQL/RLS and transaction-scoping proposal (not executed), direct runtime-role negative access tests planned for Account A/B and event/refund rows, complete lost-response and cancellation limitation matrix, and exact provider sandbox secret/isolated HTTPS callback requests. Antigravity may inspect source in a separate review candidate only; no financial serving mount or checkout activation. Remote source publication alone does not authorize payment acceptance or deployment.

## 6. TRK-01 Authenticated Integration Receipt (26 November 2026)

- **GitHub-confirmed:** `integrate/cw2-global-myhowdi-20261126` @ `131651d4ccb61b8e6bb81e81cd554a03c898ea1c` is exactly one commit ahead of preserved `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c`; 30 changed files including 6 customer source, 3 test and evidence/documentation artifacts.
- **Antigravity-reported, not independently rerun:** 35/35 authenticated local disposable PostgreSQL checks, 24/24 Chromium component checks, 21/21 route checks, 17/17 role tests, production build pass; ten mounted-app screenshots committed. Tests demonstrate selected routes and account A/B scenarios, not all 305 functionality rows.
- **Remain pending:** 43 MISSING, 91 PARTIAL, 81 BLOCKED_BACKEND and remaining unverified/provider/approval rows. Do not change classifications to VERIFIED_WORKING en masse. Check individual row acceptance evidence, resolve actual frontend implementation gaps with CW2 and narrow backend contracts with Codex, preserving payment workstream priority.
- **Governance:** GO for isolated integration candidate only; NO-GO for release, deployment, protected merge, schema migration, and payment activation. No change to the existing 20X security integration checkpoint or `MONEY_DISABLED=true`.

## 7. Antigravity Preservation and Coordination Confirmation (26 November 2026)

- Antigravity **reports preserving** `integrate/cw2-global-myhowdi-20261126` @ `131651d4ccb61b8e6bb81e81cd554a03c898ea1c` atop role-guard `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c` and reconciliation `42d70009a9cccb0c5616879ac7000118f337a685`. Existing 35 authenticated checks remain evidence for **covered scenarios only**; no rerun planned absent relevant source changes.
- **305-row register unchanged:** 91 PARTIAL, 85 IMPLEMENTED_UNVERIFIED, 81 BLOCKED_BACKEND, 43 MISSING, 3 BLOCKED_PROVIDER, 2 BLOCKED_APPROVAL, 0 VERIFIED_WORKING. Global functional completion and production release remain **NO-GO**.
- **CW2:** owns pure-frontend completion within 43 MISSING and 91 PARTIAL rows, with dependencies separated by row; also owns independently isolated Spark Music and Spark Global Intelligence implementation packages. No claims that all 134 rows are immediately buildable without classification.
- **Codex Main:** retains backend ownership for genuine blocked contracts (support messages, session revocation, notification persistence, saved-folder CRUD and vendor/rider application status), alongside its Razorpay/Cashfree sandbox and 20X work. Requests must be narrowed to verified endpoint gaps to prevent duplicate APIs and conflicting priority.
- **Antigravity:** retains integration custody, later selectively receives separate CW2 Spark branches; no speculative integration, repeat audit, financial activation, migration, protected merge or hosting action until an actual source handoff or separately authorized release gate.
- **Preserve:** `MONEY_DISABLED=true`, School PR #137 independent hold, and existing approved integration checkpoints.
