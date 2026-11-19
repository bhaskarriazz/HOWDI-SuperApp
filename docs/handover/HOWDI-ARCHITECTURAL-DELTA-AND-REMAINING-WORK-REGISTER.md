# HOWDI — Architectural Delta Register & Master Remaining-Work Register

**Document ID:** `HOWDI-ARCH-DELTA-REMAINING-WORK-20261108`  
**Date:** 8 November 2026  
**Primary Agent:** Gemini Antigravity (Incoming Long-Term Primary Implementer & Coordinator)  
**Authority:** Founder Complete Context & Source Handover  
**Status:** READ-ONLY VERIFICATION COMPLETE — INTEGRATION HOLD ACTIVE  

---

## 1. Executive Summary & Verification Receipt

Gemini Antigravity has performed an independent, evidence-grounded review of the complete project handover, connected Google Drive documents, historical handoff specifications, GitHub coordination threads, and repository source trees.

### 1.1 Documents & Files Actually Accessed and Verified

| Resource Name | Source / Location | Type / Size | Verified Access Status |
|---|---|---|---|
| **V8 Build Handoff & Flow 318 PDF** | Google Drive `1JZ1ylwu42BnDUtpE-bV3kIhN8cedGVUW` | PDF (19.1 MB, 27 Sep 2026) | **ACCESSED & VERIFIED** |
| **75 Capabilities Audit (`HOWDI-FEATURE-DISCOVERY-001`)** | Google Drive `1jkhZba9jAQjZK8CU3fJsfhbXKCXvdFIeayYUuZplaGI` | Exported MD (40.7 KB) | **ACCESSED & AUDITED** |
| **Founder Master Playbook (Move, Works, Shop, Learn)** | Google Drive `1lxg0Aqtu7RnmWsjoccv4m6VKJnIdJLo4Aw7puFdENt4` | Exported MD (29.3 KB) | **ACCESSED & AUDITED** |
| **Kisan Mitra Discovery (`HOWDI-KISAN-DISCOVERY-001`)** | Google Drive `1c2WMvjO32191oQtmbtcvbif5ztQT2JC6gswidJfehgY` | Exported MD (53.2 KB) | **ACCESSED & AUDITED** |
| **HOWDI Master Tracker** | Google Drive `14bucb8m2JEgOlZTHO70sbCmSB11byHRpAxU3f22fOcs` | Google Sheet (2.5 MB) | **ACCESSED & VERIFIED** |
| **HOWDI Spark Master Tracker** | Google Drive `1-hRd8hY_gbvCVNQXOsChCiiLStbJMCFTJ_JP_f8SdZQ` | Google Sheet (2.6 MB) | **ACCESSED & VERIFIED** |
| **Organisation P1 Evidence Folder** | Google Drive `1VM7iuycs_tjb69Zo6vcpZLL7HweNfM2b` | Drive Folder | **ACCESSED & ENUMERATED** |
| **Product Studio Compatibility Report** | Google Drive `1HalskY_DMCb8sy32Tt3YyH5SdO-IZ81p` | Markdown (13.2 KB) | **ACCESSED & VERIFIED** |
| **Gemini Charter Response Plan** | Google Drive `1qe3e_si-yzQvW0_O1-h16uJZ6gGdp41O` | Markdown (20.9 KB, SHA: `a5870653...`) | **ACCESSED & VERIFIED** |
| **Handoff Drive Folder** | Google Drive `1JSLFfPY4XNeoSI1UV5eIWk3RxVMyOvrv` | Drive Folder | **ACCESSED & VERIFIED** |
| **Local Architecture & Atlas Registers** | `docs/handover/HOWDI-ARCHITECTURE.md`, `HOWDI-SEVEN-SCREEN-MAPPING.md` | Local Repository | **ACCESSED & AUDITED** |

### 1.2 Inaccessible or Local-Only Missing Files

1. **Work R4 Remote Branch / Commit:**
   - Claude Main's local commits `b595bd5e5a9b152675edae4a2de48f3b1362925a` and `ea4d9383...` on branch `claude-temp/mappls-fe-01` are **local-only** and were blocked from push by sandbox external-write denial. They do not exist on remote `origin`.
2. **Help/Trust Preview-Focus Remote Commit:**
   - CW2 local commit `d93efa67152ee2a40ebdec7d150c9b22d9d3d9d0` is **local-only** to CW2's environment; remote Git object lookup fails.
3. **CW2 Connect Version Map Archive:**
   - ZIP file with reported SHA-256 `4c4d605789331f56b3405ea348118b83bcc4d864380b0d2c253cb7bee4e21cb4` referenced in Issue #74 comment `6721142826` is not present in root or Drive root.
4. **Historical Visual Raw Proofs:**
   - Original vector asset for HOWDI logo (`GAP-02`) and uncropped founder board art for early AUTH onboarding screens.

---

## 2. Architecture Delta Register: Historical V8 / 75 Capabilities vs. Current Invariants

This register maps every historical specification and capability against current founder-approved invariants and repository ground truth:

| Domain / Capability | Historical V8 (27 Sep 2026) / 75-Capability Audit Requirement | Current Approved Invariant (8 Nov 2026) | Current Source Reference & SHA | Verified Status | Delta & Remaining Work |
|---|---|---|---|---|---|
| **Dock Navigation** | 5-item dock: `Home`, `Connect`, `Shop`, `Works`, `Learn & Earn`. Home was a dock item; crochet-first shop focus. | **6-Pillar Frozen Dock:** `Connect · Shop · Spark · Move · Work · Learn`. Spark fixed at center. Home opens via logo (NOT dock item). | `apps/customer/src/main.jsx`, `apps/customer/src/App.jsx:10133`, `howdi-nav-freeze.test.mjs` (12/12 PASS) | **BUILT & ACCEPTED WITH SCOPE** | Historical 5-item dock is superseded. Nav freeze is enforced in code. |
| **Connect Pillar** | Secondary right-side toggle / inner post feed in Shop interface. | First-class primary social destination: feeds, Stories, channels, direct messaging, calling, creator insights. | `apps/customer/src/v8/connect/*`, `SpacesV2.jsx` (`3a1d5fd`) | **BUILT BUT UNINTEGRATED** | `SpacesV2.jsx` baseline conflict (254-line vs 184-line); C08/C09 accessibility defects pending. |
| **Shop Pillar** | Traditional handmade products, product listings, cart, reviews, order creation. | Dedicated Shop pillar with vendor storefronts, read-only catalog, guest-bag policy (`86a17a7`). Orders fail-closed; `MONEY_DISABLED = true`. | `apps/customer/src/v8/shop/*`, `server.js` S3 gate | **SECURITY-BLOCKED (Fail-Closed)** | Catalog verified. Checkout and legacy order writes strictly blocked. |
| **Spark AI** | Conceptual assistant for everyday prompts. | Fixed central dock item. AI search, cross-pillar intent routing, reading assistance, voice interaction. | `cw2/spark-frontend-build`, `apps/customer/src/v8/zen/ZenHost.jsx` | **PARTIAL IMPLEMENTATION** | Route dispatcher to Work/Shop/Learn needs unified runtime wiring. |
| **Move Pillar** | Incidental transport mentions. | Full mobility pillar: rides, driver earnings (`M12`), transport, farmer logistics, emergency ambulance concepts. | Commit `5755f0e` (M12 PG test pass), M01–M10 visual designs | **PARTIAL IMPLEMENTATION** | Driver earnings backend verified; rider dispatch and ambulance emergency flows remain design-only. |
| **Work Pillar** | Simple service listings in "Works". | Two-sided marketplace for daily-wage/hourly work, worker profiles, booking request drafts, location assistance. | Candidate `6d46d5e` (Work R3), Local `b595bd5` (Work R4) | **BUILT BUT UNINTEGRATED** | R3 independently accepted (90/90 mock); R4 account-bound draft local-only; same-tab guest-to-login boundary pending. |
| **Learn Pillar** | Basic course listings ("Learn & Earn"). | Comprehensive education pillar: courses, teacher/student journeys, skill passport, School OS integration. | PR #57 import (`2091baf`), `howdi-learn-lifecycle.test.mjs` (6/6 PASS) | **BUILT & ACCEPTED WITH SCOPE** | Frontend presentation & lifecycle verified; live School OS backend endpoint binding pending. |
| **Product Studio** | Not present in historical V8 PDF. | 12 approved presentation screens (`PS-VIS-01`..`12`) for no-code storefront themes, section reordering, click-to-pin. | Branch `496941f`, cumulative patch `howdi-product-studio-cumulative-496941f.patch` | **BUILT BUT UNINTEGRATED** | 77/77 tests pass in isolation. Greenfield patch ready for integration when Q-007 releases. 6 policy decisions held. |
| **Organisation OS** | Generic business accounts. | Multi-tenant tenant isolation, Admin Ops, HR, Pharmacy, Grocery, Store POS, Hospitality. | Branch `1e5fbc8` (Org P1: 496/496 checks across 30 rows) | **PARTIAL (P1 Mock Pass, P2 Pending)** | P1 mocked browser matrix delivered (40 shots). P2 (56 rows) pending. OBS-ORG-01 (503 empty state) open. |
| **Identity & RBAC** | Fragmented per-app login; browser-supplied IDs. | Single shared identity, public `@handle`, private internal IDs, multi-role context switcher, server-derived session actor. | Session boundary R4 (`aaa8212`), Role Center V2 (`5332b9a`) | **BUILT & ACCEPTED WITH SCOPE** | Public `@handle` enforced; phone binding enforced. W-12 session-creation race pending. |
| **Security Gates** | Not formalized in early V8. | Formal standing gates: `Q-004: NO-GO`, `Q-005: HOLD`, `Q-007: HOLD`, `M0.1-C: BLOCKED`, `MONEY_DISABLED=true`. | Repository governance & `server.js` policy | **SECURITY-BLOCKED** | All gates active and enforced. |
| **Offline & Sync** | Local IndexedDB queue mentioned (`A10`). | `HOWDI-OFFLINE-IDEMPOTENCY-SPEC-01`: 10-minute disconnection grace, canonical JSON hash, atomic server idempotency, 32KB cap. | `offline/m01-core-idempotency` | **PARTIAL IMPLEMENTATION** | Client specification mature; backend replay cache verification pending. |

---

## 3. Master Remaining-Work Register

### 3.1 Priority P0: Security Hardening, Containment & Integrity

| Item ID | Subsystem | Description | Current State | Required Action / Next Step | Owner / Blocker |
|---|---|---|---|---|---|
| **P0-01** | Backend Security | W-12 Session Creation Concurrency Race | `createUserSession()` lacks transaction-time account status revalidation. | Reserve test paths `w12-session-creation.test.cjs` and `session-creation-race.cjs`; test on disposable PG16. | Codex Main / Dedicated PG16 runtime approval required. |
| **P0-02** | Commerce Safety | Shop S3 Legacy Write Containment | `/api/orders` write endpoints blocked server-side; `MONEY_DISABLED=true`. | Maintain fail-closed state; no live payment activation or checkout reopening. | Codex Main / Standing Invariant. |
| **P0-03** | Artifact Custody | Preservation of Local-Only Deliverables | Work R4 (`b595bd5`) and CW2 Help/Trust (`d93efa67`) are local-only. | Coordinate authenticated publication of exact Git objects; do NOT fabricate synthetic substitute commits. | Claude Main & CW2 / External-write sandbox block. |
| **P0-04** | Connect Integrity | `SpacesV2.jsx` Baseline Reconciliation | 254-line protected version (`3a1d5fd`) vs 184-line variant (`e4d9155`). | Settle on 254-line version as authoritative base; secure explicit releases from Codex, PR #7, and PR #19 owners. | Claude Main / Source release register pending. |

### 3.2 Priority P1: Core Journey Verification & Controlled Integration

| Item ID | Subsystem | Description | Current State | Required Action / Next Step | Owner / Blocker |
|---|---|---|---|---|---|
| **P1-01** | Work Marketplace | Work R4 Shared-Device Draft Boundary | Signed-in draft account-bound; guest draft restores into next login on same tab. | Verify sign-out clears guest draft; test account-switching and capture 390px suggested-location layout. | Claude Code review / Claude Main publication. |
| **P1-02** | Organisation OS | Organisation P2 Verification Matrix | P1 delivered (496/496 checks across 30 rows); P2 (Sales, Grocery, POS, Hospitality) pending. | Implement additive browser tests for remaining 56 inventory rows across 4 widths. | Claude Code / Reserved test paths. |
| **P1-03** | Organisation OS | OBS-ORG-01 Error State Handling | `/spaces` 503 `ORG_NOT_READY` renders as false "no organisation" empty state. | Correct `apps/customer/src/v8/org/org.jsx` to render explicit error card with retry button. | Claude Main to assign owner. |
| **P1-04** | Connect | C08/C09 Keyboard Accessibility & Focus | C08 (12 PASS/36 FAIL); C09 (10 PASS/24 FAIL) across 4 widths. Focus not entering/restoring. | Implement bounded focus-trap and tabpanel semantics corrections after `SpacesV2.jsx` release. | CW2 / Protected-source release hold. |
| **P1-05** | Product Studio | Presentation Integration Preparation | 22 greenfield files isolated (77/77 PASS); patch ready (`496941f`). | Stand by in isolation; apply via `git apply --index` when Q-007 integration hold is released. | Gemini Antigravity / Q-007 HOLD. |
| **P1-06** | School OS | Canonical Server Integration | Batch E1 API client implemented; PR #57 frontend imported. | Wire School OS API client against canonical PostgreSQL endpoints and verify roster/attendance isolation. | Gemini / Integration gate. |
| **P1-07** | Platform Sync | Offline Idempotency Replay Verification | Spec written; client request hashing specified; server replay cache partial. | Validate atomic PostgreSQL transaction wrapping and 409 mismatch handling on offline replay. | Codex Main / Gemini. |

---

## 4. Source Ownership & Custody Transfer Register

| Target File / Module | Current Historical Owner | Reason for Disputed / Blocked Status | Required Action for Transfer |
|---|---|---|---|
| `apps/customer/src/v8/connect/SpacesV2.jsx` | Codex Main (254-line) / School PR #7 & #19 (184-line) | Competing lines & branches; silent replacement risks losing account boundary failure handling. | Claude Main documents dated release from Codex, PR #7, and PR #19 naming baseline `3a1d5fd`. |
| `apps/customer/src/v8/org/org.jsx` | Unassigned / Shared Org Base | OBS-ORG-01 (503 error state) needs a designated writer. | Claude Main formally assigns path to Claude Code or Gemini. |
| `backend/tests/w12-*` | Codex Main | Proposed additive test paths for session creation concurrency. | Codex Main retains through 20 Nov 2026; transfers to Gemini if unresolved at subscription sunset. |
| `apps/customer/src/App.jsx` | Claude Main | Central customer routing shell (23,382 lines). Unilateral edits prohibited. | Claude Main coordinates route mounting until 11 Nov 2026; transfers to Gemini upon formal handoff. |
| `apps/customer/src/v8/studio/*` | Gemini Antigravity | 100% owned by Gemini (22 greenfield files, zero collisions). | Complete and preserved. Ready for patch application. |

---

## 5. Non-Negotiable Governance Invariants

- **Standing Gates:** `Q-004: NO-GO` | `Q-005: HOLD` | `Q-007: HOLD` | `M0.1-C: BLOCKED` | `MONEY_DISABLED = true`.
- **Zero Live Financial Operations:** No payment gateway activation, wallet credit, or live checkout.
- **Zero Premature Deployment:** No AWS deployment, preview hosting, DNS changes, or hosting purchases.
- **Repository Integrity:** Working tree must remain clean with zero modified tracked files.
