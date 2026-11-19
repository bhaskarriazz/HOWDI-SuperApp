# HOWDI — Missing and Unpublished Work Audit

**Document ID:** `HOWDI-MISSING-AND-UNPUBLISHED-WORK-20261108`  
**Date:** 8 November 2026  
**Auditor:** Gemini Antigravity  
**Status:** ACTIONABLE AUDIT  

---

## 1. Exact Inventory of Missing & Unpublished Deliverables

A thorough search across 59 local repositories, the remote GitHub repository, and Google Drive establishes the precise inventory of work that is referenced in Issue #74 but physically inaccessible:

### 1.1 Work R4 Local Commits (Claude Main)
- **Reported Commits:** `b595bd5e5a9b152675edae4a2de48f3b1362925a` (and subsequent test-only commit starting with `ea4d9383...`).
- **Reported Branch:** `claude-temp/mappls-fe-01` based on `6d46d5e`.
- **Status:** **UNPUBLISHED & PHYSICALLY MISSING FROM LOCAL & GITHUB**.
- **Root Cause:** Claude Main's runtime sandbox blocked external git push operations (`git push` failed due to network / token isolation).
- **Files Modified (Per Receipt `6721141992`):**
  - `apps/customer/src/v8/work/bookDraft.mjs`
  - `apps/customer/src/v8/work/ZenWorkRequest.jsx`
  - `apps/customer/src/v8/work/ZenWorkBook.jsx`
  - `apps/customer/src/v8/work/zen-work.css`
  - `apps/customer/tests/zen-work-draft.test.mjs`
- **Critical Unresolved Defect:** Guest draft persistence restores into whichever account logs in next on the same browser tab, creating a shared-device privacy issue.
- **Recovery Requirement:** The original Git commit object must be pushed via an authenticated Git transport by Claude Main, or the 5-file diff must be exported as an authenticated patch and verified against base `6d46d5e`. Under NO circumstances should Gemini fabricate substitute synthetic commits and label them as Claude Main's original.

### 1.2 Help/Trust Preview-Focus Commit (Codex Workspace 2)
- **Reported Commit:** `d93efa67152ee2a40ebdec7d150c9b22d9d3d9d0` (Parent: `cfa4f35a2cfc...`, Tree: `6a995dd8483d...`).
- **Status:** **UNPUBLISHED & PHYSICALLY MISSING FROM LOCAL & GITHUB**.
- **Root Cause:** CW2 created the commit locally in its workspace, but remote push failed or was not executed prior to session boundary.
- **Recovery Requirement:** CW2 must publish the exact commit object using an authorized authenticated Git publisher, or export an authenticated patch preserving the exact tree `6a995dd8483d...`.

### 1.3 Connect `SpacesV2.jsx` Version Conflict
- **Authoritative Version (254 lines):** Blob `3a1d5fd5b993c4f419d1dcfdd642ae2b36695603`. Present locally in `C:\Users\Temp\AppData\Local\Temp\howdi-b0-successor-*` (commit `0d309a7` / PR #30 `3eeafbb`). Contains crucial failure-handling and account-boundary isolation logic.
- **Variant Version (184 lines):** Blob `e4d9155f50a86cae9cb9b02697fbe69bb673a25c`. Present in School PR #7 and PR #19. Truncates error and boundary protections.
- **Status:** **LOCAL OBJECT PRESERVED — SOURCE RELEASE BLOCKED**.
- **Recovery Requirement:** Claude Main must obtain explicit, dated releases from Codex Main, PR #7 owner, and PR #19 owner naming `3a1d5fd` as the canonical base before CW2 or Gemini applies C08/C09 keyboard accessibility corrections.

### 1.4 W-12 Session Creation Concurrency Race (Codex Main)
- **Status:** **TESTS UNRESERVED — RUNTIME BLOCKED**.
- **Target Paths:** `backend/tests/w12-session-creation.test.cjs` and `backend/tests/w12-pg/session-creation-race.cjs`.
- **Blocker:** Tests require a dedicated, disposable PostgreSQL 16 cluster on loopback. Codex Main has not obtained explicit ownership reservation or runtime execution clearance.
- **Recovery Requirement:** Formal path reservation and founder runtime authorization required.

### 1.5 Organisation OBS-ORG-01 Error State
- **Status:** **UNASSIGNED DEFECT**.
- **Issue:** HTTP 503 `ORG_NOT_READY` in `apps/customer/src/v8/org/org.jsx` displays an empty state instead of an error state.
- **Recovery Requirement:** Formal assignment by Claude Main to designate a specific owner to patch the error card.
