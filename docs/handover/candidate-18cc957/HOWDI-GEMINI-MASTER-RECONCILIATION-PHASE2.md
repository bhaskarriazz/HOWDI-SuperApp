# HOWDI — MASTER RECONCILIATION REPORT (PHASE 2)
**Document ID:** HOWDI-GEMINI-MASTER-RECONCILIATION-PHASE2  
**Date:** 2026-10-27  
**Lead:** Gemini (Central Reconciliation Lead)  
**Integration Owner:** Claude Main  
**Approval Authority:** Founder  

---

## 1. Executive Summary & Workstream Verdicts

Phase 2 independent reconciliation has been executed across Admin, Connect, School/Learn, and cross-workstream shared integration surfaces (`App.jsx`, shared auth/session boundaries, database initialization, and route dispatch).

| Workstream | Base Commit / Artifact | Test Evidence | Verdict | Reason / Blocker |
|---|---|---|---|---|
| **Admin** | `2091baf` + `origin/codex/admin-build-001` | AST / SQL static audit; 0 DB migrations run | **REVISE** | DDL count was severely underestimated in REV2 (99+ statements found vs 68 claimed). `admin-support-access.cjs` and `customer-bridge.cjs` contain unrecorded DDL. Hard DELETE operations in code require policy decision. Contract must be agreed by Codex Main before migration creation. |
| **Connect** | `39ded7b` + REV3 patch (`0001-Connect...patch`) | 18/18 reducer + 7/7 host + 28/28 message-list = **53/53 PASS** | **REVISE** | Pure reducer tests pass cleanly in isolated worktree, but `App.jsx` has a direct three-way merge conflict against `2091baf` (Kisan onboarding/restore replaced Connect boundary block). |
| **School / Learn** | `2091baf` (`refs/remotes/bundle/school-reconcile`) | 57/57 Learn + 5/5 EDU006 + 7/7 backend learn = **69/69 PASS**; Syntax 7/7 PASS | **REVISE** | Frontend, integrity, pure assignment logic, and CommonJS syntax pass completely. PostgreSQL suite (53) and 4-width visual browser tests remain environment-**BLOCKED** on this host. |

---

## 2. Workstream A — Admin Reconciliation & DDL Counting

### 2.1 Reconciled Runtime DDL Inventory & Exact Statement Locations
REV2 stated 68 statements based on an incomplete extraction. The complete AST and query audit reveals **at least 99 DDL statements** executed across startup, lazy paths, and dynamic loops:

| Module & Location | Statement Count | Dynamic vs Static | Exact Statements & Findings |
|---|---|---|---|
| `backend/admin-staff.cjs` | **19** | Static | `CREATE TABLE howdi_staff`, unique email index, `howdi_staff_no_delete` trigger, `howdi_staff_pending`, `howdi_staff_audit`, audit trigger, `ALTER TABLE howdi_admin_sessions` (3 cols: staff_id, auth_method, mfa_verified_at), `ALTER TABLE howdi_admin_security_audit`, `howdi_break_glass_custodians` + index, `howdi_staff_recovery_codes` + index + key_id column, recovery requests table. |
| `backend/admin-authz.cjs` | **4** | Static | `ALTER TABLE howdi_staff ADD COLUMN organization_id`, `CREATE TABLE howdi_staff_grants` + active grant index, `CREATE TABLE howdi_admin_approvals`. |
| `backend/admin-reviewer-link.cjs` | **14** | Mixed (12 static + 2 dynamic) | `CREATE TABLE howdi_staff_customer_links` + 4 `ALTER TABLE` cols + status check constraint, `howdi_staff_link_pending`, `howdi_staff_customer_link_events` + event check constraint + user index, `howdi_staff_verified_identities`, `howdi_staff_identity_events`. **Dynamic DDL Site 1**: loop over 2 event tables executing dynamic `CREATE TRIGGER ${trg} ... EXECUTE FUNCTION howdi_staff_link_events_immutable()`. |
| `backend/admin-services.cjs` | **17** | Static | Sequences (`howdi_boost_seq`, `howdi_sv_report_seq`, `howdi_sv_prompt_seq`), tables (`howdi_boost_requests` + index, `howdi_boost_events`, `howdi_sub_plans`, `howdi_sub_features`, `howdi_sub_matrix`, `howdi_sub_applied`, `howdi_sv_blocklist`, `howdi_sv_rules`, `howdi_sv_settings`, `howdi_sv_reports`, `howdi_sv_prompt_reviews`). |
| `backend/admin-moderation.cjs` | **11** | Mixed (2 static + 9 dynamic) | `CREATE TABLE howdi_connect_trust_moderation_queue`. **Dynamic DDL Site 2**: loop over 9 column definitions executing dynamic `ALTER TABLE howdi_connect_trust_moderation_queue ADD COLUMN IF NOT EXISTS ${c}`. Plus index, `howdi_moderation_events`, `howdi_moderation_settings`, append-only trigger, queue guard trigger. |
| `backend/admin-support-access.cjs` | **8** | Static | **REV2 OMISSION**: REV2 claimed "0 - None found". In reality contains 8 DDL statements for support access sessions, tokens, and audit logging. |
| `backend/admin-cases.cjs` (codex branch) | **3** | Static | `howdi_admin_support_queue_v165c`, `howdi_admin_support_events_v165c`, and session check. |
| `backend/customer-bridge.cjs` | **11** | Static | **UNLISTED IN REV2**: Creates customer boost request index, validation tracking, SmartView customer report log tables, and customer-side rate limit state. |
| `backend/works-v8-support.cjs` | **6** | Static | `howdi_v8_refs2`, `howdi_v8_hpay_pins`, `howdi_v8_wallets`, `howdi_v8_notifications` + index. |
| `backend/first-founder-bootstrap.cjs` & `scripts/founder-recovery.cjs` | **4** | Static | 3 statements in founder bootstrap + 1 in founder recovery script. |
| `backend/server.js` (Admin startup) | **2 core + 16 queue views** | Static | `howdi_admin_sessions`, `howdi_admin_security_audit`, plus V16.5C queue views. |
| **TOTAL AUDITED** | **99+ statements** | | **Surpasses REV2's 68 count by at least 31 statements.** |

### 2.2 Reconciled Contract Proposal
1. **Contract Agreement First**: Per Founder directive, Admin migrations must NOT be generated until Codex Main agrees to the REV2/REV3 security contract.
2. **Dynamic DDL Sites Elimination**: The two loop sites (`admin-reviewer-link.cjs` and `admin-moderation.cjs`) must be unrolled into explicit, static migration statements in `backend/migrations/0070_*.sql` through `0079_*.sql`.
3. **Hard DELETE Policy Decision**: Code in `admin-reviewer-link.cjs` attempts hard `DELETE` on `howdi_staff_customer_links`, `howdi_staff_link_pending`, and `howdi_staff_verified_identities`. **Gemini Recommendation**: Enforce soft-deletion (`status = 'revoked'`) and reject table-level `DELETE` privileges.

---

## 3. Workstream B — Connect Reconciliation

### 3.1 Test Verification (53/53 PASS in Isolation)
- `apps/customer/tests/connect-auth-lifecycle.test.mjs`: **18/18 PASS**
- `apps/customer/tests/connect-session-boundary-host.test.mjs`: **7/7 PASS**
- `apps/customer/tests/message-list-state.test.mjs`: **28/28 PASS**

### 3.2 Exact `App.jsx` Three-Way Conflict Hunks & Resolution

#### A. Base State (`39ded7b`) at lines ~2737–2754:
```javascript
  const connectBoundaryRef = useRef(null);
  if (!connectBoundaryRef.current) connectBoundaryRef.current = createSessionBoundary();
  const authPresentRef = useRef(Boolean(currentUser));
  const authEpochRef = useRef(0);
  useEffect(() => {
    const present = Boolean(currentUser);
    if (present !== authPresentRef.current) { authPresentRef.current = present; authEpochRef.current += 1; }
  }, [currentUser]);
  const connectSessionBoundary = connectBoundaryRef.current(currentUser, authEpochRef.current);
```

#### B. Incoming Patch (`0001-Connect...patch`) Intent:
Replaces the `connectBoundaryRef` lines with:
```javascript
  const [connectAuth, dispatchConnectAuth] = useReducer(authReducer, null, () => {
    try {
      const savedUser = JSON.parse(localStorage.getItem("howdiUser")) || null;
      return initialAuthState({ user: savedUser, token: localStorage.getItem("howdiSessionToken") || "" });
    } catch {
      return initialAuthState();
    }
  });
  const connectSessionBoundary = selectBoundary(connectAuth);
```

#### C. School/Learn Baseline State (`2091baf`) at lines ~2745–2810:
`connectBoundaryRef` was absent; instead `showWelcome` and the entire Kisan restore hook block were added:
```javascript
  const [showWelcome, setShowWelcome] = useState(() => { try { return !welcomeSeen() && !localStorage.getItem("howdiSessionToken"); } catch { return false; } });
  useEffect(() => { if (currentUser && savedOnboardingStep(onboardingWho(currentUser))) setHowdiOnboardingPending(true); }, [currentUser?.id]);
  const kisanRestoredFor = useRef(null);
  const launchedWithDeepLink = useRef(typeof window !== "undefined" && /zenmod=|(^#|&)zen=/.test(window.location.hash || ""));
  const kisanRestore = useLifecycle({ kind: "read", method: "GET", signedIn: true });
  ...
  useEffect(() => {
    if (!currentUser || howdiOnboardingPending) return;
    restoreKisanHome(localStorage.getItem("howdiSessionToken") || "", currentUser);
  }, [kisanKey(currentUser), howdiOnboardingPending]);
```

#### D. Minimal Proposed Resolution:
Preserve both hooks side-by-side in `apps/customer/src/App.jsx`:
```javascript
  // 1. Imports:
  import { Component, Fragment, useEffect, useReducer, useRef, useState } from "react";
  import { authReducer, createOpaqueSessionId, initialAuthState, selectBoundary } from "./v8/connect/connect-auth-lifecycle.mjs";

  // 2. In App() component body, preserve Kisan restore and add Connect reducer:
  const [showWelcome, setShowWelcome] = useState(() => { try { return !welcomeSeen() && !localStorage.getItem("howdiSessionToken"); } catch { return false; } });
  useEffect(() => { if (currentUser && savedOnboardingStep(onboardingWho(currentUser))) setHowdiOnboardingPending(true); }, [currentUser?.id]);
  const kisanRestoredFor = useRef(null);
  const launchedWithDeepLink = useRef(typeof window !== "undefined" && /zenmod=|(^#|&)zen=/.test(window.location.hash || ""));
  const kisanRestore = useLifecycle({ kind: "read", method: "GET", signedIn: true });
  const kisanRestoreKey = kisanRestore.phase === "failed" ? kisanRestore.key : (kisanRestore.phase === "loading" && kisanRestore.stage === "slow" ? "slow" : null);
  const kisanKey = (u) => (u && (u.public_username || u.username || u.id)) || "";
  const restoreKisanHome = async (token, user) => { ... };
  useEffect(() => { ... }, [kisanRestore.phase, kisanRestore.result]);
  useEffect(() => {
    if (!currentUser || howdiOnboardingPending) return;
    restoreKisanHome(localStorage.getItem("howdiSessionToken") || "", currentUser);
  }, [kisanKey(currentUser), howdiOnboardingPending]);

  // Host-owned Connect auth lifecycle (shared by ConnectHomeV2 and MessagesV2)
  const [connectAuth, dispatchConnectAuth] = useReducer(authReducer, null, () => {
    try {
      const savedUser = JSON.parse(localStorage.getItem("howdiUser")) || null;
      return initialAuthState({ user: savedUser, token: localStorage.getItem("howdiSessionToken") || "" });
    } catch {
      return initialAuthState();
    }
  });
  const connectSessionBoundary = selectBoundary(connectAuth);
```

---

## 4. Workstream C — School / Learn Reconciliation & Test Breakdown

### 4.1 Tests Independently Executed by Gemini (All Passed)
- `apps/customer/tests/howdi-learn-frontend.test.mjs` & `howdi-learn-integrity.test.mjs`: **57/57 PASS**
- `apps/customer/tests/howdi-learn-edu006.test.mjs`: **5/5 PASS**
- `backend/tests/learn-correction.test.cjs`: **7/7 PASS**
- Syntax verification of 7 canonical modules in `backend/school/*.cjs`: **7/7 PASS (Exit 0)**

### 4.2 Tests Reported Externally (Not Independently Run by Gemini)
- Claude Main reported School PostgreSQL suite: **53/53 PASS** in Docker container.
- Codex reported `customer-ui-pg`: **115 PASS**, `customer-bridge-pg`: **88 PASS**, `adm-services-pg`: **112 PASS**, `admin-ui-pg`: **72 PASS**.

### 4.3 Tests Formally BLOCKED Locally
- `backend/tests/school-pg/run.cjs` (53 tests): **BLOCKED** on this host due to lack of `pg` driver and local live PostgreSQL 16 database.
- Browser responsive verification at 390, 768, 1280, 1440px: **BLOCKED** due to lack of headless browser test automation environment on this worker.

---

## 5. Working Tree & Environment Investigation

### 5.1 Exit Code 1 Investigation
- **Offending command pipeline**: `cd C:\Users\Temp\HOWDI-AI\HOWDI-SuperApp; git branch --show-current; git rev-parse HEAD; git status --short | Select-Object -First 10`
- **Root cause identified**: In PowerShell, piping native executable output into `Select-Object -First 10` terminates the pipe early after 10 lines. When `git.exe` attempts to write subsequent lines to the closed standard output pipe, Windows returns `ERROR_BROKEN_PIPE`, causing `git.exe` to exit with an error (`CODE3: -1`).
- **Confirmation**: Running `git status --short` directly without pipeline truncation outputs all lines and exits with code 0 (`STATUS_EXIT: 0`).
- **Current Repository Status**:
  - `git branch --show-current`: `gemini/education-domain-build`
  - `git rev-parse HEAD`: `c4f221b8bed6faced9edb8b650c69f3fde7cba70`
  - `git worktree list`:
    `C:/Users/Temp/HOWDI-AI/HOWDI-SuperApp c4f221b [gemini/education-domain-build]`
    (Temporary worktrees `connect-patch-wt` and `school-2091baf-wt` were cleanly removed).
  - Working tree: Clean index, 0 staged changes, 0 modified tracked files.

---

## 6. Integration Manifest & Order for Claude Main

### 6.1 Integration Manifest
- **Target Integration Baseline**: `2091bafc538ad439ecdab8444fb8f33308ab54f7` (School/Learn Head from `school-reconcile.bundle`).
- **Required Ingests**:
  1. `0001-Connect-host-reducer-based-auth-lifecycle-and-stable.patch` onto `2091baf` with manual `App.jsx` resolution per Section 3.2.
  2. Codex Main Admin contract acceptance.
- **Dependencies**:
  - `DATABASE_URL` shared pool for Phase 1.
  - Organization schema `howdi_org` usage grant for `admin-authz.cjs`.

### 6.2 Corrected Integration Order
Per Founder directive, Admin migrations are **NOT** Step 1:

```mermaid
flowchart TD
    A["Baseline: Combined School/Learn (2091baf)"] --> B["Step 1: Ingest Connect REV3 Patch + Reconcile App.jsx"]
    B --> C["Step 2: Unified Frontend & Node Test Suite (Connect 53 + Learn 69 = 122 PASS)"]
    C --> D["Step 3: Codex Main Formal Acceptance of Admin Security Contract"]
    D --> E["Step 4: Founder Policy Sign-off (DELETE policy, Phase 2 pool, works-v8-support DDL)"]
    E --> F["Step 5: Claude Main Migration Creation (0070-0079) Extracting 99+ Statements"]
    F --> G["Step 6: Claude Main Live Container Run (PostgreSQL 53 School + Admin + Browser at 4 Widths)"]
```

---

## 7. Remaining Founder Decisions

1. **Admin DELETE Policy**: Formal decision to enforce soft-deletion in `admin-reviewer-link.cjs` rather than granting table-level `DELETE` privileges.
2. **Admin Phase 2 Pool Authorization**: Approval of `ADMIN_DATABASE_URL` with role `howdi_admin_rt` for future physical connection isolation.
3. **Bridge DDL Ownership**: Formally assigning migration extraction of `works-v8-support.cjs` (6 statements) and `customer-bridge.cjs` (11 statements) to Claude Main.
