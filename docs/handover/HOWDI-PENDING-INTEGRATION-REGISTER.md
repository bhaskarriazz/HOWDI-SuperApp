# HOWDI — PENDING INTEGRATION & HANDOFF REGISTER
**Last Updated:** 26 November 2026 (CW2 Global My HOWDI / Spark Music reassignment / Codex HPay receipt)  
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
| **TRK-01** | **Global My HOWDI Functionality** | **CW2 implementation; Antigravity integration** | CW2 branch `cw2/global-myhowdi-completion-20261126` @ `4921a94a24a8b467b9e1fa537552eda48214e1b4`; 212 historical + 93 discovered controls | **SOURCE HANDOFF DELIVERED; FUNCTIONAL ACCEPTANCE BLOCKED.** 24/24 synthetic Chromium cases and build reported passing. Register: 91 PARTIAL, 81 BLOCKED_BACKEND, 85 IMPLEMENTED_UNVERIFIED, 43 MISSING, 3 BLOCKED_PROVIDER, 2 BLOCKED_APPROVAL; zero authenticated VERIFIED_WORKING. Antigravity to selectively integrate and test mounted app, two-account isolation, support, privacy and role states; CW2 retains scoped frontend gaps. |
| **TRK-02** | **20X Role Lifecycle Acceptance** | **Codex Main** | Role application policies & verification pipelines | **RUNTIME ACCEPTANCE OPEN.** Generic entry and role guard accepted in isolated integration; Vendor/Worker/Teacher and organisation full role lifecycles require domain-backed tests. Rider capability and Institute/Startup ownership decisions remain open. |
| **TRK-03** | **Razorpay / Cashfree / HOWDI Turbo Sandbox** | **Codex Main; Antigravity future integration** | Local-only `codex/hpay-razorpay-cashfree-sandbox-20261126` @ `0564171dbd52c141dfb820d6db4160016b42bc92`, parent `3d1c1ea6`; merchant accounts active, business KYC Founder-confirmed | **LOCAL SOURCE DELIVERED; NOT PUSHED OR PROVIDER-TESTED.** Five files including unapplied SQL proposal; 16/16 mocked tests reported passing. Next: secret scan, remote publish isolated branch, documented provider sandbox credential provisioning and explicit fresh disposable DB approval. RLS/direct DB isolation, Razorpay lost-order-response recovery, Cashfree termination contract, cancellation, Turbo, payouts/settlements and live activation remain unresolved. `MONEY_DISABLED=true`. |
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
- **Codex / TRK-03:** `0564171dbd52c141dfb820d6db4160016b42bc92` is **agent-reported local only**, not remotely verified. This register must not represent Razorpay/Cashfree as contacted or sandbox-accepted. SQL is an unapplied proposal, not an approved migration. Credentials and webhook secrets must be provisioned using an approved secret store, not chat or Git.
- **CW2 / TRK-06:** GitHub Copilot's inaccessible worktree is a tool-access blocker; it is not an implementation defect. CW2 takes ownership on an isolated branch after confirming repository access and protecting its Global My HOWDI work.
- **Founder decisions pending:** Rider/Move capability and Institute/Startup application activation rules; music content-rights and selected provider approvals; financial database, merchant product permissions and live payment release remain separate gates.
- **Documentation governance:** This register is maintained only on the dedicated documentation tracking branch. Do not update accepted integration SHA or merge this documentation into release branches without explicit review.
