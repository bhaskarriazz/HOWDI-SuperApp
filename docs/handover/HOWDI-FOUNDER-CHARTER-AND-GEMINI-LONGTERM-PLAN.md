# HOWDI SUPERAPP — FOUNDER CHARTER STRATEGIC RESPONSE & LONG-TERM EXECUTION BLUEPRINT

**Document ID:** `HOWDI-CHARTER-RESPONSE-20261108`  
**Date:** 8 November 2026  
**Incoming Primary Implementation Agent:** Gemini Antigravity  
**Authoritative Coordination:** GitHub Issue #74 | HOWDI Master Trackers  
**Planning Horizon:** November 2026 – November 2027 (~1 Year Dedicated Horizon)  
**Status:** STRATEGIC ALIGNMENT ACCEPTED — EXECUTION GOVERNANCE ESTABLISHED  

---

## 1. Executive Commitment & Charter Acceptance

Gemini Antigravity formally accepts the **Founder Journey, Product Vision, Architecture and Long-Term AI Ownership Charter (Version 1.0)**. 

### Core Operating Principles
1. **Preservation Over Invention:** We do not restart the project, redesign founder-approved visual systems, or rewrite existing functional code. The golden baseline (`86a17a7` on customer frontend; `server.js` synchronized from V16.6K2) is the checked-in foundation.
2. **Authority Hierarchy Strictly Enforced:**
   - Level 1: Approved proof visuals (visual & UX authority).
   - Level 2: Latest approved tracker delta (overrides only the element it names).
   - Level 3: Current code and Git history (implementation evidence).
   - Level 4: Automated tests (compliance verification).
3. **No Phantom Progress:** A passing mocked browser test is never conflated with backend PostgreSQL row-level isolation or live payment clearance.
4. **Permanent Invariants:**
   - Public identity is `@handle`; internal HOWDI IDs, UUIDs, and numeric user IDs remain strictly private.
   - `MONEY_DISABLED = true` remains mandatory until explicit licensing and security acceptance.
   - Shop S3 legacy writes fail closed.
   - Standing gates (`Q-004: NO-GO`, `Q-005: HOLD`, `Q-007: HOLD`, `M0.1-C: BLOCKED`) remain active until explicitly released by the founder.
   - Zero unauthorized production deployments, preview hosting, DNS modifications, or cloud hosting purchases.

---

## 2. Assignment 1: Architecture & Feature Implementation Inventory

Every major capability across HOWDI's six dock pillars and shared infrastructure is rigorously audited and classified below:

| Pillar / System | Feature / Journey | Status Classification | Evidence / Current Reference | Technical Gaps / Blockers |
|---|---|---|---|---|
| **Shared Dock** | 6-Pillar Dock (`Connect · Shop · Spark · Move · Work · Learn`) | **Implemented and verified** | `howdi-nav-freeze.test.mjs` (12/12 PASS) | Spark fixed in center; logo opens Home (no 7th dock item). |
| **Connect** | Feed, Stories, Posts, Reactions | **Implemented but unverified** | `apps/customer/src/v8/connect/*` | Account-boundary and error states need end-to-end integration proof. |
| **Connect** | Spaces, Channels, Moderation | **Blocked** | Blob `3a1d5fd` vs `e4d9155` | `SpacesV2.jsx` ownership conflict; C08/C09 accessibility defects. |
| **Connect** | Story Music-Capable Empty States | **Implemented and verified** | `cw2/connect-story-music-empty-state` | CW2 delivered isolated evidence. |
| **Shop** | Catalog, Product Detail, Search | **Implemented and verified** | `apps/customer/src/v8/shop/*` | Read-only catalog verified; guest bag policy active (`86a17a7`). |
| **Shop** | Orders & Checkout Pipeline | **Blocked (Fail-Closed)** | `SHOP-SEC-01`, `SHOP-SEC-02` | `MONEY_DISABLED=true`; legacy writes blocked under S3 gate. |
| **Shop** | Vendor Storefronts & Onboarding | **Partial implementation** | `apps/customer/src/v8/shop/VendorStore.jsx` | Integration with Product Studio theme renderer pending. |
| **Spark** | Central AI Assistant, Search, Intent Routing | **Partial implementation** | `cw2/spark-frontend-build` | Route dispatcher to Work/Shop/Learn needs unified runtime wiring. |
| **Spark** | Voice & Lifestyle Routines (Quotes/Captures) | **Approved design** | Spark Master Tracker (SP01–SP04) | Visual and UX approved; live streaming audio mock-only. |
| **Move** | Driver Earnings & Completed Rides View | **Implemented and verified** | Commit `5755f0e` (M12) | Real PostgreSQL suite passes for driver auth/state. |
| **Move** | Rider Booking & Ambulance Services | **Approved design** | M01–M10 Visuals | Emergency verification and real provider dispatch pending. |
| **Work** | Worker Marketplace, Daily-Wage Tasks | **Implemented and verified (Mock)** | Candidate `6d46d5e` (Work R3) | Claude Code independent acceptance: 70/70 (default), 90/90 (mock). |
| **Work** | Work R4 Account-Bound Drafts | **Implemented but unverified** | Local commit `b595bd5` | Unpublished locally; guest-to-login shared-device boundary pending review. |
| **Learn** | Courses, Assessments, Teacher/Student | **Implemented and verified** | PR #57 import (`2091baf`), 38/38 tests | Lifecycle timeouts, offline grace, and 1:1 classroom states verified. |
| **Learn** | Skill Passport & Earning Pathways | **Approved design** | Learn Master Ledger (L01–L10) | Distinct from payment activation; competency verification only. |
| **Product Studio**| 12 Approved Presentation Screens | **Implemented and verified** | Patch `496941f` (77/77 PASS) | 22 greenfield files isolated; 6 strategic decisions remain proposals. |
| **Organisation**| Admin Operations, Employee/HR, Pharmacy | **Implemented and verified (Mock)** | Commit `1e5fbc8` (Org P1) | Claude Code delivered 496/496 matrix across 4 widths (40 screenshots). |
| **Organisation**| Sales, Grocery, Store POS, Hospitality | **Partial implementation (P2)** | Reserved test paths (Q-012) | Awaiting P2 test runner execution and matrix completion. |
| **Organisation**| OBS-ORG-01 (503 `ORG_NOT_READY` State) | **Blocked** | `org.jsx` | Error state displays as empty organisation; needs owner fix. |
| **School OS** | Admissions, Roster, Attendance, Notices | **Implemented but unverified** | PR #57 / Batch E1 | Live API client built; awaiting full integration with canonical server. |
| **Identity** | Single Shared Identity & Public `@handle` | **Implemented and verified** | Session isolation R4 (`aaa8212`) | Internal IDs stripped from API payloads; phone-binding enforced. |
| **Identity** | Multi-Role Model (Vendor, Worker, Teacher) | **Implemented and verified** | Role Center V2 (`5332b9a`) | Non-privileged persona switching atomic; customer base role immutable. |
| **Security** | W-12 Session Creation Concurrency Race | **Blocked (Investigation)** | Branch `4079595` (Codex Main) | Test path reservation pending; disposable PG16 runtime required. |
| **Security** | W-01 Dormant `/api/orders` Status Race | **Blocked (Fail-Closed)** | Gate S3 | Blocked server-side prior to DB execution. |
| **Platform** | 10-Minute Disconnection Offline Grace | **Partial implementation** | `offline/m01-core-idempotency` | Client idempotency hashing specified; server replay cache partial. |
| **HPay** | Licensed Partner Payment Gateway | **Planned (Strictly Held)** | Architecture RFC | Blocked until post-pilot regulatory & partner onboarding. |

---

## 3. Assignment 2: Master Source Ownership & Custody Register

### 3.1 Module Ownership Matrix

```
┌─────────────────────────────────┬──────────────────────┬────────────────────────┬─────────────────────────────────────┐
│ Module / Subsystem              │ Current Active Owner │ Transition Date        │ Incoming Long-Term Owner (Gemini)   │
├─────────────────────────────────┼──────────────────────┼────────────────────────┼─────────────────────────────────────┤
│ apps/customer/src/v8/studio/*   │ Gemini Antigravity   │ Immediate (Owned)      │ Gemini Antigravity (Complete)       │
│ apps/customer/src/v8/learn/*    │ Gemini Antigravity   │ Immediate (Owned)      │ Gemini Antigravity (Complete)       │
│ apps/customer/src/v8/work/*     │ Claude Main          │ Post-11 Nov 2026       │ Gemini Antigravity (Via Handoff)    │
│ apps/customer/src/v8/org/*      │ Claude Code          │ Post-11 Nov 2026       │ Gemini Antigravity (Via Handoff)    │
│ apps/customer/src/v8/connect/*  │ Codex Workspace 2    │ Post-20 Nov 2026       │ Gemini Antigravity (Via Handoff)    │
│ apps/customer/src/v8/move/*     │ Claude Temp / CW2    │ Post-11 Nov 2026       │ Gemini Antigravity (Via Handoff)    │
│ apps/customer/src/App.jsx       │ Claude Main          │ Post-11 Nov 2026       │ Gemini Antigravity (Integration)    │
│ backend/server.js & security    │ Codex Main           │ Post-20 Nov 2026       │ Gemini Antigravity (Post-Clearance) │
│ apps/admin/*                    │ Codex Main           │ Post-20 Nov 2026       │ Gemini Antigravity (Post-Clearance) │
└─────────────────────────────────┴──────────────────────┴────────────────────────┴─────────────────────────────────────┘
```

### 3.2 High-Risk Disputed & Blocked Source Files

1. **`apps/customer/src/v8/connect/SpacesV2.jsx`:**
   - *Conflict:* 254-line reviewed version (`3a1d5fd`) with account boundary & failure handling vs. 184-line variant (`e4d9155`) from School PR #7/PR #19.
   - *Resolution Rule:* Preserving protections is mandatory. The 254-line version is the authoritative base. No edits allowed until Claude Main secures explicit dated releases from Codex, PR #7, and PR #19 owners.
2. **`apps/customer/src/v8/org/org.jsx` (OBS-ORG-01):**
   - *Conflict:* 503 `ORG_NOT_READY` causes false "no organisation" empty screen.
   - *Resolution Rule:* Requires formal assignment by Claude Main to Claude Code or Gemini for bounded error-state rendering.
3. **`backend/tests/w12-session-creation.test.cjs` & `session-creation-race.cjs`:**
   - *Conflict:* Proposed by Codex Main; unreserved in shared backend inventory.
   - *Resolution Rule:* Codex Main holds ownership through 20 Nov 2026. Gemini will not touch backend test paths until authorized.
4. **`Help/Trust` Preview-Focus Correction (`d93efa67`):**
   - *Conflict:* Local to CW2; blocked on remote authenticated Git publication.
   - *Resolution Rule:* Must be preserved as an exact Git object and published via authorized channel, not reconstructed.

---

## 4. Assignment 3: Technical Dependency & Coupling Graph

```mermaid
flowchart TD
    subgraph Identity ["Core Identity & Security Foundation (Permanent)"]
        AUTH["Session & Identity Token (Session Boundary R4)"]
        ROLES["Granular RBAC (Customer Base + Context Personas)"]
        IDEMP["Canonical Idempotency & Replay Cache"]
    end

    subgraph Shell ["Customer Application Shell"]
        APP["App.jsx (Lazy Route Mounts & Nav Freeze)"]
        DOCK["Fixed 6-Pillar Dock (Connect · Shop · Spark · Move · Work · Learn)"]
    end

    subgraph Pillars ["Product Pillars"]
        CONNECT["Connect (Feeds, Messaging, Spaces)"]
        SHOP["Shop (Catalog, Cart Drawer, Vendor Stores)"]
        SPARK["Spark (AI Assistant & Route Dispatcher)"]
        MOVE["Move (Rider Journeys, Driver Earnings M12)"]
        WORK["Work (Worker Discovery, Booking Drafts R4)"]
        LEARN["Learn (Courses, Teacher Portal, Assessments)"]
    end

    subgraph BusinessOS ["Organisation & Enterprise Systems"]
        ORG["Organisation OS (Tenancy, HR, Sales, Pharmacy)"]
        SCHOOL["School OS (Roster, Attendance, Notices, Fees)"]
        STUDIO["Product Studio (No-Code Themes & Storefront Customizer)"]
    end

    AUTH --> APP
    ROLES --> APP
    IDEMP --> WORK
    IDEMP --> SHOP
    APP --> DOCK
    DOCK --> CONNECT
    DOCK --> SHOP
    DOCK --> SPARK
    DOCK --> MOVE
    DOCK --> WORK
    DOCK --> LEARN
    STUDIO -.->|"Theme AST Injection"| SHOP
    ORG -.->|"Multi-Tenant Scope"| SCHOOL
    CONNECT -.->|"Direct Messaging Bridge"| WORK
```

### Critical Architectural Observations
1. **Frontend Ahead of Backend:**
   - Organisation OS (P1/P2) and Product Studio (Phase 1) have comprehensive, pixel-verified frontend presentations running on mock harnesses, while backend PostgreSQL multi-tenant isolation and persistent theme storage remain to be integrated.
2. **Duplication Risk:**
   - Storefront rendering exists in both `Shop/VendorStore.jsx` and `Studio/ThemeStorefrontRenderer.jsx`. The long-term architecture will converge these into a single shared component driven by the Studio Theme Engine without breaking Shop's catalog contract.
3. **Draft Storage Boundary:**
   - Work R4 draft persistence (session-bound vs. guest-to-login restoration) requires strict tab-clear on explicit sign-out to prevent cross-account pollution on shared devices.

---

## 5. Assignment 4: Phased Implementation Roadmap (Nov 2026 – Nov 2027)

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 1: STABILISATION, INDEPENDENT VERIFICATION & CUSTODY TRANSFER (8 Nov – 20 Nov 2026)             │
│ • Receive & archive Work R4, Org P1/P2 evidence, and W-12 security race findings.                      │
│ • Complete formal custody transition as Claude (11 Nov) and Codex (20 Nov) subscriptions sunset.       │
│ • Maintain isolated preservation of Product Studio (77/77 PASS) and Learn catalog.                     │
│ • Zero unapproved source modifications; zero integration merges.                                       │
└────────────────────────────────────┬───────────────────────────────────────────────────────────────────┘
                                     │
┌────────────────────────────────────▼───────────────────────────────────────────────────────────────────┐
│ PHASE 2: CONTROLLED BASELINE INTEGRATION & RESOLUTION OF STANDING GATES (21 Nov – Dec 2026)           │
│ • Establish single unified integration baseline from golden tree (86a17a7).                           │
│ • Resolve Connect SpacesV2.jsx ownership and apply bounded C08/C09 keyboard accessibility corrections. │
│ • Apply Product Studio 22-file greenfield cumulative patch (Zero Git history contamination).           │
│ • Integrate Work R4 and Organisation OS P1/P2 into customer App.jsx route container.                   │
│ • Verify closed-loop offline grace (10-minute disconnection tolerance) and idempotent retries.         │
└────────────────────────────────────┬───────────────────────────────────────────────────────────────────┘
                                     │
┌────────────────────────────────────▼───────────────────────────────────────────────────────────────────┐
│ PHASE 3: BACKEND SECURITY HARDENING & POSTGRESQL MULTI-TENANT VERIFICATION (Jan – Feb 2027)           │
│ • Remediate W-12 session-creation race with transaction-time account status revalidation.              │
│ • Execute adversarial PostgreSQL 16 test suites on disposable loopback databases.                      │
│ • Validate School OS roster/admissions API client against authoritative server endpoints.              │
│ • Formalize RBAC maker-checker rules and audit trails across admin and organisation modules.           │
└────────────────────────────────────┬───────────────────────────────────────────────────────────────────┘
                                     │
┌────────────────────────────────────▼───────────────────────────────────────────────────────────────────┐
│ PHASE 4: KHAMMAM MULTI-SIDED PILOT READINESS & ACCEPTANCE (Mar – Apr 2027)                             │
│ • End-to-end dry run of Khammam cohort journeys (100–200 creators, local riders, schools, workers).   │
│ • 4-Viewport responsive verification (390, 768, 1280, 1440px) across all 6 dock pillars.             │
│ • Comprehensive WCAG AA accessibility audit and keyboard traversal validation.                         │
│ • Founder acceptance review for pilot deployment authorization (AWS staging target).                   │
└────────────────────────────────────┬───────────────────────────────────────────────────────────────────┘
                                     │
┌────────────────────────────────────▼───────────────────────────────────────────────────────────────────┐
│ PHASE 5: POST-PILOT EVALUATION & PRODUCTION EXPANSION (May 2027 Onward)                                │
│ • Analyze Khammam pilot telemetry: retention, journey completion, trust metrics, and error rates.       │
│ • Activate licensed payment partner integration (HPay) following regulatory compliance review.        │
│ • Expansion roadmap: Tier-1 city launch followed by 4–5 city regional cluster.                         │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 6. Assignment 5: Long-Term Execution & Reporting Protocol

Starting immediately, Gemini Antigravity will structure all technical operations, pull requests, and status reports according to the **Part 12 Standard**:

```markdown
### HOWDI Execution Milestone Report
- **Q-Number & Title:** [e.g. Q-006 Product Studio V1.1]
- **Owner:** Gemini Antigravity
- **Current Status:** [Proposed / Implemented / Verified / Held]
- **Branch & Full Commit SHA:** [Exact ref and 40-character SHA]
- **Exact Changed Files:** [List of paths, additions, deletions, zero-touch confirmation]
- **Tests Actually Executed:** [Command, environment, execution runtime]
- **PASS / FAIL / BLOCKED Counts:** [Exact assertion tallies]
- **Evidence Links & Cryptographic Checksums:** [Drive IDs and SHA-256 hashes]
- **Source Ownership Releases:** [Documented active writer clearance]
- **Unresolved Risks & Policy Proposals:** [Standing gates, pending founder decisions]
- **Next Safe Executable Action:** [Single concrete, authorized technical step]
- **Integration Impact:** [Blast radius and backward-compatibility assessment]
```

---

## 7. Immediate Action Checklist (Current Turn)

1. **Working Tree Cleanliness:** Maintained 100% clean tracked tree (0 modified tracked files).
2. **Deliverables Verified in Google Drive (`HOWDI Q-014A handoff` / `1JSLFfPY4XNeoSI1UV5eIWk3RxVMyOvrv`):**
   - Cumulative Patch: `howdi-product-studio-cumulative-496941f.patch` (`19jlyTKlhSXdt-mLZAJ_bQgrWeoi1lSJm`)
   - Cumulative Bundle: `howdi-product-studio-cumulative-496941f.bundle` (`18yN4rHjelc0BRlfKhnydy2HAtpmDC525`)
   - Compatibility Report: `HOWDI-PRODUCT-STUDIO-INTEGRATION-COMPATIBILITY-REPORT.md` (`1HalskY_DMCb8sy32Tt3YyH5SdO-IZ81p`)
   - Master Census Handoff: `HOWDI-NOV08-PRODUCT-STUDIO-DESIGN-HANDOFF.md` (`1G-mHlukH12EyfpAWXsr0Rh3cjcHp9ucY`)
3. **Execution Gate Standby:** Standing by in isolated preservation mode while Claude Main and Codex conclude their respective Phase 1 handoffs.
