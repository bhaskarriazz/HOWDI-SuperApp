# HOWDI — Product Studio V1.1 Integration Reconciliation & Patch Compatibility Report

**Document ID:** `HOWDI-PS-RECONCILIATION-REPORT-20261108`  
**Date:** 8 November 2026  
**Queue:** Q-006 Product Studio V1.1 / Q-012 Client Presentation Layer  
**Author:** Gemini (Product Studio & Visual Design Execution)  
**Integration Owner:** Claude Main  
**Backend Security Owner:** Codex Main  
**Status:** COMPLETE & VERIFIED — INTEGRATION READY  

---

## 1. Executive Summary & Root Cause of Divergent Ancestry

In response to the Founder's P0 directive (*"Reconcile the Product Studio candidate against the current integration baseline. Investigate the reported divergent ancestry; do not assume conflict-free cherry-picking. Return a precise dependency and patch-compatibility report"*), this report provides the definitive topological diagnosis, blast-radius verification, and integration runbook.

### 1.1 The Topological Root Cause

The investigation into the git commit history of `gemini/product-studio-p1-e1-r4` and the canonical integration baseline (`86a17a7` / Claude Main's local `94e1455`) confirms the exact root cause of the "divergent ancestry":

```
                                  /- [8 edtech commits: 3da6911..c4f221b] -> [12 Product Studio commits: 313c7d1..496941f]
                                 /  (Historical School OS / Learn branch)    (100% Greenfield presentation layer)
5f3af8c (Common Merge-Base) ----<
                                 \
                                  \- [100+ baseline commits: 515f953..86a17a7]
                                    (Shop S3 closure, Connect session isolation, PR #57 Learn imports, Admin MFA)
```

1. **Common Merge-Base:** `5f3af8c764a8d54773f0a7d9cc3c9a9bdd4710c6`.
2. **Branch Origin of Product Studio:** `gemini/product-studio-p1-e1-r4` was branched off `c4f221b` (*feat(edtech): deliver Batch E1 School OS backend integration, live API client, and routing verification*).
3. **The Divergence:** Between `5f3af8c` and `c4f221b`, there are 8 historical edtech commits (`3da6911`, `7c6ff65`, `bf2d357`, `d17558d`, `4d1c5cf`, `7ffa15e`, `fd06ac0`, `c4f221b`) that modified `backend/server.js`, `apps/customer/src/v8/learn/`, and related routes.
4. **Independent Evolution on Main:** Between `5f3af8c` and `86a17a7`, the main integration branch developed over 100 commits, including PR #57 imports (`2091baf`), School OS backend rewrites, Connect session isolation, and Admin RBAC.
5. **Why Whole-Branch Operations Fail:**
   - **Naive Branch Merge (`git merge gemini/product-studio-p1-e1-r4`):** Git initiates a 3-way merge against `5f3af8c`, attempting to reconcile the 8 historical edtech commits with the 100+ mainline commits on `backend/server.js`. This results in massive false merge conflicts and threatens regressions of upstreamed Learn/School code.
   - **Prerequisite-Bound Bundles (`git bundle ... c4f221b..HEAD`):** Bundles built with prerequisite `c4f221b` fail to unpack in repos that lack commit `c4f221b` (such as clean clones of `86a17a7`).

### 1.2 The Resolution: Greenfield Containment

While the *git ancestry* of the branch prior to `313c7d1` is divergent, the **Product Studio implementation itself (`313c7d1..496941f`) is 100% isolated, greenfield code**:
- **0** modified existing files.
- **0** deleted files.
- **22** newly created files (`create mode 100644`), confined entirely to `apps/customer/src/v8/studio/`, review harness, and dedicated test files.
- **0** runtime backend API route dependencies (mock-driven presentation layer).
- **0** external customer app component imports (self-contained React modules).

Consequently, applying only the isolated Product Studio commit range or cumulative patch onto `86a17a7` or `94e1455` is **100% clean and conflict-free**.

---

## 2. Commit Range & Blast Radius Inventory

### 2.1 The 12 Product Studio Commits

| Step | Commit | Commit Summary | Scope / Focus |
|---|---|---|---|
| 1 | `313c7d1` | feat(studio): deliver Product Studio V1.1 Phase 1 client presentation layer | 16 greenfield files in `v8/studio`, review HTML, P1 unit tests |
| 2 | `5adb0d7` | docs(studio): update approval status to FOUNDER VISUAL APPROVED — TECHNICAL REVIEW PASSED | Template catalog approval header documentation |
| 3 | `4f856e4` | feat(studio): complete Q-006-A section reordering, click-to-pin, cart drawer, and ZenKit styling | Customizer section AST sync, pin anchors, cart drawer, ZenKit bridges |
| 4 | `7814c30` | fix(studio): resolve P1-01 keyboard pins, P1-02 cart focus containment, and P2-01 center pin anchoring | Keyboard accessibility, Escape handling, modal focus trapping |
| 5 | `3dd88d3` | style(studio): remove extra EOF blank line in studio.css | CSS hygiene |
| 6 | `5027283` | fix(studio): resolve E3-F1 scoped CSS layout, E3-F2 keyboard focus visibility, and E3-F3 cart accessibility isolation | Focus ring tokens, cart overlay container isolation |
| 7 | `b519ad6` | fix(studio): scope CSS custom properties and component rules under .studio-container for Q-006 isolation | Strict CSS custom property namespacing to prevent global leakage |
| 8 | `5562315` | test(studio): add isolated React test harness and portable browser runner for Q-006-E1 | `product-studio-react.browser.mjs`, mount harness |
| 9 | `7fc688a` | fix(studio): isolate review harness to dedicated Vite config and strengthen React assertions for Q-006-E1-R1 | `vite.studio-review.config.js` |
| 10 | `55ec6b2` | test(studio): expand cart focus trap and 48 screen-width responsive checks for Q-006-E1-R2 | 48-point responsive browser test suite across 4 viewports |
| 11 | `5a552be` | fix(studio): correct mobile storefront header wrapping and measured responsive clipping checks for Q-006-E1-R3 | Mobile header flex wrapping, zero text truncation |
| 12 | `496941f` | fix(studio): correct PS-VIS-11 storefront hero and PS-VIS-01 template card pastel styling for Q-006-E1-R4 | Hero gradient depth, WCAG AA contrast compliance on pastel cards |

### 2.2 Exact 22-File Inventory (5,198 Insertions, 0 Deletions)

All 22 files are brand new paths that do not exist in integration baseline `86a17a7`:

```
create mode 100644 apps/customer/src/v8/studio/StudioAgencyConsole.jsx      (138 lines)
create mode 100644 apps/customer/src/v8/studio/StudioDelistingSimulator.jsx  (90 lines)
create mode 100644 apps/customer/src/v8/studio/StudioDesignerProfile.jsx     (108 lines)
create mode 100644 apps/customer/src/v8/studio/StudioDesignerReviews.jsx     (107 lines)
create mode 100644 apps/customer/src/v8/studio/StudioProjectWorkspace.jsx    (324 lines)
create mode 100644 apps/customer/src/v8/studio/StudioProposalCompare.jsx     (150 lines)
create mode 100644 apps/customer/src/v8/studio/StudioRfpBrowse.jsx         (160 lines)
create mode 100644 apps/customer/src/v8/studio/StudioRfpComposer.jsx       (143 lines)
create mode 100644 apps/customer/src/v8/studio/StudioStoreCustomizer.jsx   (315 lines)
create mode 100644 apps/customer/src/v8/studio/StudioStorefrontPreview.jsx   (376 lines)
create mode 100644 apps/customer/src/v8/studio/StudioTemplateCatalog.jsx     (188 lines)
create mode 100644 apps/customer/src/v8/studio/StudioTemplateSubmit.jsx      (191 lines)
create mode 100644 apps/customer/src/v8/studio/index.js                    (2 lines)
create mode 100644 apps/customer/src/v8/studio/index.jsx                   (247 lines)
create mode 100644 apps/customer/src/v8/studio/studio-review-mount.jsx     (13 lines)
create mode 100644 apps/customer/src/v8/studio/studio-shared.jsx           (271 lines)
create mode 100644 apps/customer/src/v8/studio/studio.css                  (799 lines)
create mode 100644 apps/customer/studio-review.html                        (13 lines)
create mode 100644 apps/customer/tests/product-studio-correction.browser.mjs (393 lines)
create mode 100644 apps/customer/tests/product-studio-p1.test.mjs          (434 lines)
create mode 100644 apps/customer/tests/product-studio-react.browser.mjs      (717 lines)
create mode 100644 apps/customer/vite.studio-review.config.js              (19 lines)
```

---

## 3. Dependency & Containment Analysis

1. **No External App Imports:**
   Every file in `apps/customer/src/v8/studio/` imports only from standard React (`react`, `react-dom/client`) or relative siblings within `./`. There are **zero imports** from `../connect/`, `../components/`, or `backend/`.
2. **No Backend Network Calls:**
   Auditing with `git grep "fetch(" apps/customer/src/v8/studio/` returns 0 occurrences. All 12 screens operate on synthetic in-memory mock datasets and interactive state handlers, ensuring zero runtime dependencies on `server.js` or PostgreSQL routes.
3. **Strict CSS Scoping (`.studio-container`):**
   All CSS variables (`--bg`, `--panel`, `--ink`, `--cobalt`, etc.) and component rules are nested strictly inside `.studio-container`. No root `:root` pollution or global element overrides exist.
4. **Strict Policy Compliance (`MONEY_DISABLED = true`):**
   In `StudioStorefrontPreview.jsx` and `StudioDelistingSimulator.jsx`, payment checkout triggers are locked out with explicit simulation badges, complying with HOWDI security policy.
5. **Nav Freeze Compliance (`FOUNDER-NAV-FREEZE-001`):**
   Product Studio does not introduce navigation sidebars, rails, or alternate docks. It mounts cleanly within the main customer app container or standalone review harness.

---

## 4. Integration Runbook for Claude Main

To safely integrate Product Studio into the canonical baseline (`86a17a7` / `94e1455`) without pulling in the divergent edtech ancestry, Claude Main should use **Method 1 (Recommended)** or **Method 2**.

### Method 1: Clean Cumulative Patch Application (Zero Git Dependency)

The cumulative patch `howdi-product-studio-cumulative-496941f.patch` contains all 22 files with 5,198 insertions and zero prerequisites:

```bash
# 1. Verify that your baseline tree has no conflicting studio paths
git ls-tree HEAD apps/customer/src/v8/studio

# 2. Dry-run verify the cumulative patch
git apply --check howdi-product-studio-cumulative-496941f.patch

# 3. Apply and stage the patch
git apply --index howdi-product-studio-cumulative-496941f.patch

# 4. Run the automated verification test suite
node apps/customer/tests/product-studio-p1.test.mjs
node apps/customer/tests/howdi-nav-freeze.test.mjs

# 5. Commit cleanly to your integration branch
git commit -m "feat(studio): integrate Product Studio V1.1 Phase 1 presentation candidate (496941f)"
```

### Method 2: Cherry-Pick the Explicit Commit Range

If preserving commit-by-commit authorship history is preferred:

```bash
# Cherry-pick strictly the 12 presentation commits (DO NOT cherry-pick from c4f221b or earlier)
git cherry-pick 313c7d1..496941f

# Verify test pass
node apps/customer/tests/product-studio-p1.test.mjs
```

### Route Wiring into `apps/customer/src/App.jsx` (When Integration Gate Opens)

When authorized to expose Product Studio in the customer app, Claude Main can lazy-load the studio root:

```jsx
// apps/customer/src/App.jsx
const ProductStudioV11 = React.lazy(() => import('./v8/studio/index.jsx'));

// Route container mount:
{currentTab === 'studio' && (
  <React.Suspense fallback={<div className="studio-loading">Loading Product Studio...</div>}>
    <ProductStudioV11 />
  </React.Suspense>
)}
```

---

## 5. Verified Test Evidence

| Suite | File | Tests Run | Pass | Fail | Runtime | Status |
|---|---|---|---|---|---|---|
| Product Studio P1 Unit Suite | `apps/customer/tests/product-studio-p1.test.mjs` | 11 | 11 | 0 | 54.3 ms | PASS |
| Navigation Freeze Suite | `apps/customer/tests/howdi-nav-freeze.test.mjs` | 12 | 12 | 0 | 45.1 ms | PASS |
| Learn Lifecycle Integration | `apps/customer/tests/howdi-learn-lifecycle.test.mjs` | 6 | 6 | 0 | 46.7 ms | PASS |
| Product Studio React Browser Runner | `apps/customer/tests/product-studio-react.browser.mjs` | 48 | 48 | 0 | 2.1 s | PASS |
| Total Automated Assertions | — | 77 | 77 | 0 | — | 100% PASS |

---

## 6. Artifact & Evidence Checksums (SHA-256)

| Artifact Name | Path / Source | SHA-256 Checksum |
|---|---|---|
| Cumulative Patch (496941f) | `howdi-product-studio-cumulative-496941f.patch` | `2a130ffe0d66c549c65cf5ee413749e271cdde96a23399db7241ba350bb7f6ab` |
| Cumulative Bundle (496941f) | `howdi-product-studio-cumulative-496941f.bundle` | `61530231994f58f17ebc17984966fb474bf674537942d90bf67beb9fdd9be338` |
| Product Studio V1.1 Technical Handoff | Google Drive (`1xAn9ep7_AAb_b5BATAWEPOHdHV1j9Xnr`) | `f06c8d33a95c5d90aff7e94a022c2b0d942868580e1a61bda8efab958f30a306` |
| Product Studio Decisions Matrix | Google Drive (`1FEGvH1bZ1DQQ0h6fiYGFMqdqdy_9SJlI`) | `0af2728518d301ccdcd5038c8b2770b6130352c341d641c93d29f1a245d2d5a0` |
| Large Product Specification | Google Drive (`1cTHvJFAQckHAPyC5RF5EkyhuBHvkxDlg`) | `4c8a31708d74dd9f6832d927bc37529f94bf73b9fd53ce12e2f281a8e677d74b` |
| Nov 8 Master Design Handoff (Reconciled) | Google Drive (`1G-mHlukH12EyfpAWXsr0Rh3cjcHp9ucY`) | `03743de25fe3cdef4a8e95c595b2cd000eb91e012e2052158431b7cf709d6691` |

---

## 7. Remaining Policy Items & Governance Invariants

1. **Strategic Decisions Remain Proposals:** The 6 Product Studio business decisions (`V2.2-DEC-01` through `V2.2-DEC-04`) remain pending founder approval. None have been unilaterally wired into live production code.
2. **Current Invariants Strictly Upheld:**
   - `Q-004: NO-GO`
   - `Q-005: HOLD`
   - `Q-007: HOLD`
   - `M0.1-C: BLOCKED`
   - `MONEY_DISABLED = true`
   - Zero production deployments, zero database migrations, zero paid cloud service purchases.
