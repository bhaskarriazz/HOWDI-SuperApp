# HOWDI — Master Source Inventory

**Document ID:** `HOWDI-MASTER-SOURCE-INVENTORY-20261108`  
**Date:** 8 November 2026  
**Auditor:** Gemini Antigravity (P0 Source Recovery & Reconciliation Audit)  
**Scope:** Local Laptop Filesystem (Drive C:)  
**Status:** COMPLETE & GROUNDED  

---

## 1. Discovered Repositories & Workspaces Census

A complete recursive filesystem scan of Drive `C:\` identified **59 local Git repositories and active worktrees**, spanning original August–September 2026 projects, current development lines, daily Codex archives, and staging worktrees:

| Category | Root Directory Path | Active Branch / HEAD SHA | Historical Period / Focus |
|---|---|---|---|
| **Original 2026 Project** | `C:\Users\ADMIN\Projects\HOWDISHOP` | `main` (`c4a5764`) | Aug–Sep 2026 original HOWDISHOP project (`origin: bhaskarriazz/HOWDISHOP.git`). Contains 37 remote tracking branches (`claude/howdi-v8-build`, `codex/hpay-*`, `connect-v16.6K3`, `v8-foundation`). |
| **Current SuperApp Repo** | `C:\Users\Temp\HOWDI-AI\HOWDI-SuperApp` | `gemini/q012-studio-learn-catalog` (`eb211ba`) | Active multi-agent development repository (`origin: bhaskarriazz/HOWDI-SuperApp.git`). |
| **Connected Worktree 1** | `C:\Users\Temp\candidate-connect-school-wt` | `gemini/candidate-connect-school-2091baf` (`18cc957`) | Connect / School OS PR #57 candidate integration worktree. |
| **Connected Worktree 2** | `C:\Users\Temp\cw2-connect-reshare-wt` | `cw2/connect-story-reshare-p1` (`d7f9fd8`) | CW2 Connect Story reshare branch worktree. |
| **Connected Worktree 3** | `C:\Users\Temp\q012a-site-studio-wt` | `claude/q012a-site-studio-r1` (`c0aad79`) | Claude Q-012A Site Studio worktree. Contains bundle `howdi-q012-a-r1-bundle-c0aad79.bundle`. |
| **Review Worktree 4** | `C:\Users\Temp\m1-scratch` | Detached / scratch (`824764f`) | Move M1 verification scratch worktree. |
| **Review Worktree 5** | `C:\Users\Temp\review-ps-b519ad6` | Detached (`b519ad6`) | Product Studio checkpoint review worktree. |
| **VS Code Transfer 1** | `C:\Users\Temp\Downloads\HOWDI-VSCODE-TRANSFER\HOWDISHOP` | `main` | Original VS Code export copy of HOWDISHOP. |
| **VS Code Transfer 2** | `C:\Users\Temp\Downloads\HOWDI-VSCODE-TRANSFER\howdi-october-recovered` | `main` | October recovery export snapshot. |
| **Integration Backups** | `C:\Users\Temp\Documents\HOWDI-BACKUPS\integration-cd54590-20261029` | Commit `cd54590` | Verified snapshot of commit `cd54590` (INT-CRASH-01 fix). |
| **Integration Baseline** | `C:\Users\Temp\Documents\HOWDI-INTEGRATION\p0-baseline` | Commit `86a17a7` | Verified integration baseline reference. |
| **Integration Recovery** | `C:\Users\Temp\Documents\HOWDI-INTEGRATION\p0-recovery` | Commit `86a17a7` | Working recovery worktree for P0 baseline. |
| **Integration Ref** | `C:\Users\Temp\Documents\HOWDI-INTEGRATION\ref-c967` | Commit `c967...` | Intermediate integration reference. |
| **Local Test Workspace**| `C:\Users\Temp\Documents\HOWDI-LOCAL-TEST` | `main` | Local test running directory. |
| **Recovered Snapshot** | `C:\Users\Temp\Documents\HOWDI-recovered-bb17dc0` | Commit `bb17dc0` | Recovered golden snapshot of `bb17dc0`. |
| **Codex Daily Archives** | `C:\Users\Temp\Documents\Codex\*` (28 repos) | Various (2026-10-04 to 2026-11-08) | Daily work directories: `q004-ms01-r2`, `shop-sec-02`, `Q012C-C7`, `howdi-superapp-codex`, `howdi-c4-source.bundle`. |
| **Ephemeral Test Clones**| `C:\Users\Temp\AppData\Local\Temp\*` (14 repos) | Various | `howdi-b0-successor-*` (contains blob `3a1d5fd` in commit `0d309a7`), `howdi-q012-r*-fresh-clone`. |

---

## 2. Uncommitted & Staged Artifacts in Current SuperApp Repo

The active working tree at `C:\Users\Temp\HOWDI-AI\HOWDI-SuperApp` has **0 modified tracked files** and maintains the following key standalone candidate bundles and patches in the root directory:

- `howdi-product-studio-cumulative-496941f.patch` (SHA-256: `2a130ffe0d66...`, 235,916 bytes)
- `howdi-product-studio-cumulative-496941f.bundle` (SHA-256: `61530231994f...`, 82,238 bytes)
- `howdi-product-studio-v1.1-complete-b519ad6.bundle` (17.2 MB)
- `howdi-q012-d-deliverables-eb211ba.bundle` (4.1 MB)
- `howdi-q012-a-r1-bundle-c0aad79.bundle` (1.4 MB)
- `HOWDI-PS-V1.1-SCREENSHOTS-EVIDENCE.zip` (3.6 MB)
- `HOWDI-PS-V1.1-REACT-RESPONSIVE-EVIDENCE.zip` (634.9 KB)
- `HOWDI-ACCOUNT-RECOVERY-R3-CW2-HANDOFF.zip` (18.4 KB)

---

## 3. Discovered Visual Proof Archives (Downloads & Documents)

- `C:\Users\Temp\Downloads\CONNECT-CORRECTED-BOARDS-1632.zip` (10.7 MB)
- `C:\Users\Temp\Downloads\CONNECT-VISUAL-BOARDS-JV-FR.zip` (15.3 MB)
- `C:\Users\Temp\Downloads\CONNECT-C15-C18-20261014.zip` (3.2 MB)
- `C:\Users\Temp\Downloads\ZEN-BUILD-R2-20261015-FINAL.zip` (multi-part 146 MB archive)
- `C:\Users\Temp\Downloads\WORKS-FE-SMOKE-001-screenshots-and-proof.zip` (3.2 MB)
- `C:\Users\Temp\Downloads\HOWDI-CONNECT-SESSION-ISOLATION-R4-CW2-HANDOFF.zip` (136.4 KB)
