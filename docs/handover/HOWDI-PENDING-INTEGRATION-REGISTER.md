# HOWDI — PENDING INTEGRATION & HANDOFF REGISTER
**Last Updated:** 26 November 2026  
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
| **TRK-01** | **Global My HOWDI Functionality** | **CW2** | 212-item dedicated baseline across 14 sections | **PENDING CW2 HANDOFF.** Antigravity will NOT modify My HOWDI frontend. Waiting on CW2 reviewed source patch, control-by-control functionality matrix, and acceptance evidence. |
| **TRK-02** | **20X Role Lifecycle Acceptance** | **Codex Main** | Role application policies & verification pipelines | **PENDING CODEX ACCEPTANCE.** Generic entry closed; awaiting domain-owned approval pipelines (Vendor business/KYC, Worker verification, Admin MFA review). |
| **TRK-03** | **Payment Gateway & Turbo Sandbox** | **Codex Main** | Razorpay, Cashfree, HOWDI Turbo sandbox | **PENDING CODEX DELIVERY.** Merchant accounts confirmed active and KYC verified. Antigravity will NOT implement gateways or touch financial code. Waiting on Codex provider sandbox. |
| **TRK-04** | **School Program Governance** | **Independent** | PR #137 | **HELD.** Kept strictly independent and unmerged pending separate Founder review. |
| **TRK-05** | **Hosting & Release Governance** | **Founder / Joint** | Final security audit & release criteria | **STRICT NO-GO.** Operating on disposable PG16 (`55439`). No production migrations, no protected merges, live payment disabled. |

---

## 3. Active Release Holds & Boundaries

1. **`MONEY_DISABLED = true`** — Enforced globally across backend and client runtime.
2. **Zero Migrations** — No schema alterations or migrations applied to production databases.
3. **Protected Merges Blocked** — All work isolated to review/integration candidate branches.
4. **No Live Payments** — Gateways held in sandbox/mock modes until Codex provider package is received.
5. **Publication Visibility** — Public reads strictly require committed `PUBLISHED` status.
6. **Feature Holds** — Social History, Celebrate Today, and Community Events remain held per owner contracts.
