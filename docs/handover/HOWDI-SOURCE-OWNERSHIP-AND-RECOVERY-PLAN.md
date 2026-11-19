# HOWDI — Source Ownership & Recovery Plan

**Document ID:** `HOWDI-SOURCE-OWNERSHIP-RECOVERY-PLAN-20261108`  
**Date:** 8 November 2026  
**Auditor:** Gemini Antigravity  
**Status:** ACTIONABLE PLAN  

---

## 1. Subscription Sunset Schedule & Ownership Transition

| AI Agent | Current Scope | Access Expiry Date | Transition Protocol |
|---|---|---|---|
| **Claude Main** | Q-001, Q-007, Work R4, Connect coordination | **11 November 2026** | Claude Main publishes Work R4 exact commits or exports unified patch. Claude Main documents dated release for `SpacesV2.jsx` and assigns `org.jsx`. Post-11 Nov, primary integration coordination transfers to Gemini. |
| **Claude Code** | Q-012 Organisation P1/P2, Work independent review | **11 November 2026** | Claude Code completes Organisation P1/P2 evidence. Post-11 Nov, reserved Organisation test paths transfer to Gemini. |
| **Codex Main** | Q-004 backend security, W-12 race runner | **20 November 2026** | Codex Main retains W-12 investigation and prepares PG16 contract. Post-20 Nov, backend security transfers to Gemini. |
| **Codex Workspace 2**| Q-005 Connect C08/C09, Q-012E Help/Trust | **20 November 2026** | CW2 publishes exact Help/Trust commit `d93efa67` and Connect C08/C09 plan. Post-20 Nov, Connect frontend transfers to Gemini. |
| **Gemini Antigravity**| Q-006 Product Studio, Q-012 Learn, Theme Engine | **Dedicated Long-Term (~1 Year)** | Assumes primary implementation and coordination custody across all pillars post-transition. |

---

## 2. Exact Path Releases Required Before Modification

Under strict HOWDI visual authority and source ownership rules, Gemini will NOT modify protected files without explicit, recorded owner clearance:

1. **`apps/customer/src/v8/connect/SpacesV2.jsx`:**
   - *Current Baseline:* 254-line reviewed version (`3a1d5fd`) preserved in local cache.
   - *Clearance Needed:* Formal release statement from Claude Main, Codex Main, and PR #7/#19 owners authorizing incoming writer (CW2 or Gemini) to patch lines 136–254 for C08/C09 accessibility without altering boundary protections.
2. **`apps/customer/src/v8/org/org.jsx` (OBS-ORG-01):**
   - *Clearance Needed:* Formal path assignment by Claude Main designating Gemini or Claude Code to fix the 503 error card.
3. **`backend/tests/w12-*`:**
   - *Clearance Needed:* Explicit reservation by Codex Main before 20 Nov, or formal handover to Gemini.
4. **`apps/customer/src/App.jsx`:**
   - *Clearance Needed:* Claude Main retains route mounting custody until 11 Nov; transfers to Gemini upon formal subscription sunset.

---

## 3. Safe Recovery Protocol for Trapped Commits

To recover Work R4 (`b595bd5`) and Help/Trust (`d93efa67`) without fabricating commits:

1. **Claude Main Work R4:**
   - If direct `git push` remains blocked by the sandbox, Claude Main must export the clean 5-file diff as a standalone patch (`work-r4-account-drafts-b595bd5.patch`) and upload it to Google Drive folder `1VM7iuycs_tjb69Zo6vcpZLL7HweNfM2b` or coordination issue #74.
   - The patch can then be verified against base `6d46d5e` using `git apply --check` and committed with explicit authorship attribution.
2. **CW2 Help/Trust (`d93efa67`):**
   - CW2 must export the exact commit diff or bundle (`howdi-help-trust-d93efa67.patch`) and upload it to Google Drive folder `1JSLFfPY4XNeoSI1UV5eIWk3RxVMyOvrv` with verified SHA-256.
   - Preserves exact commit tree `6a995dd8483d...` without identity distortion.

---

## 4. Controlled Integration Sequence (Post Q-007 Release)

```
Step 1: Verify Golden Baseline (86a17a7) in detached worktree
Step 2: Apply Work R4 authenticated patch -> Run Work test suite (94/94)
Step 3: Apply Product Studio 22-file cumulative patch -> Run Studio test suite (77/77)
Step 4: Integrate Organisation OS P1/P2 test runner
Step 5: Apply bounded Connect SpacesV2.jsx C08/C09 accessibility corrections
Step 6: Remediate W-12 backend concurrency on disposable PG16 loopback
Step 7: Run complete system-wide test battery (Unit, Responsive, Accessibility, Offline)
Step 8: Produce Unified Release Candidate Report for Founder Review
```
