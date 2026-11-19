# HOWDI ZEN V2 VISUAL GAP REPORT
**Document ID:** `HOWDI-ZEN-V2-VISUAL-GAP-REPORT`  
**Date:** 27 October 2026 (IST)  
**Status:** Visual Authority Audit & Gap Analysis (Read-Only)  
**Author:** Gemini Central Reconciliation Lead (Temporary Assignment 001)  
**Audience:** Founder, Claude Main, CW2, Codex Main, and ChatGPT Reviewer  

---

## 1. Visual Authority Framework & Core Rules

Visual implementation in HOWDI is governed strictly by the **HOWDI Visual Authority Rule** checked into `AGENTS.md`. Code, tests, and tracker records cannot override approved visual proofs.

### Hierarchy of Authority
1. **Approved Proof Visuals:** The supreme UI/UX authority for every screen they cover.
2. **Latest Approved Tracker Delta:** Overrides *only* the specific element it names (e.g. prompt duration or button label), preserving the remainder of the approved composition.
3. **Current Code & Git History:** Implementation evidence only; never design authority when conflicting with proofs.
4. **Automated Tests:** Proof of technical compliance; never a source of visual design.

### Mandatory Approval Viewport Widths
Every production screen must be verified brick-by-brick at four mandatory widths:
- **`390px`**: Mobile portrait baseline.
- **`768px`**: Tablet portrait baseline.
- **`1280px`**: Desktop standard / tablet landscape baseline.
- **`1440px`**: Desktop wide baseline.

---

## 2. Global Shell & Palette Conflict Analysis

A critical visual rendering defect was identified during the Zen V2 shell runtime audit (Issue Ref: `HOWDI-OPEN-DEFECTS.md` §3):

### The Cream vs. Blue-White Shell Mismatch
- **Approved Proof Specification:** The Zen V2 customer shell is designed with an organic, warm cream background theme (`#FBF9F4` / `#F8F6F0`).
- **Observed Runtime Behavior:**
  - The cream background styling in `apps/customer/src/App.css` applies exclusively to `<html>`.
  - The inner `<body>` and React application root container (`#root` / `.howdi-app-container`) default to or render an unstyled blue-white palette (`#FFFFFF` / `#F1F5F9`).
- **Impact:** When viewing on desktop (1280px and 1440px), the outer margins show cream while the active content area flashes bright blue-white, breaking visual continuity.
- **Required Resolution:** Founder confirmation is required to normalize the root container background tokens across all Zen V2 theme providers without destabilizing high-contrast dark mode.

---

## 3. The 180 Pending Visual Proposals Analysis

Per Founder Decision 2 recorded in `HOWDI-APPROVED-VISUAL-INDEX.md`, the **180 proposal screens** in the visual register are classified as `PENDING founder visual acceptance`. 

> [!WARNING]
> The label *"Approved by global authorisation"* in legacy tracking sheets was an administrative placeholder and does **NOT** constitute visual approval.

### Module Breakdown of Pending Proposals
The 180 pending screens are distributed across 23 modules as follows:

| Module | Pending Screens | Key Proposal Screen IDs | Primary Missing Visual Evidence |
| :--- | :---: | :--- | :--- |
| **Sports** | 18 | `SPT001`–`SPT018`, `SPD001`–`SPD006` | Live score boards, tournament brackets, ticket booking flow (390w & 1440w) |
| **Org-Admin** | 17 | `OAD001`–`OAD017` | Multi-branch tenant switchers, staff capability matrix, maker-checker modal |
| **School OS** | 15 | `SCH001`–`SCH015`, `CAHUB` | Student report card layouts, timetable conflict grid, guardian consent sheet |
| **Org-Sales** | 15 | `CRM001`–`CRM015` | Lead pipeline kanban, quotation generator, commission payout ledger |
| **Org-Hospitality** | 15 | `HOT001`–`HOT015`, `BOOKHOS1` | Table reservation floor map, room housekeeping status, guest bill summary |
| **Org-POS** | 12 | `POS001`–`POS012` | Register shift open/close, barcode scanner overlay, split-bill receipt preview |
| **Org-HR** | 11 | `OHR001`–`OHR011` | Employee leave calendar, attendance biometric log, salary slip generator |
| **Org-Employee** | 10 | `EMP001`–`EMP010` | Worker shift calendar, task punch-in, grievance submission form |
| **Org-Store** | 10 | `STR001`–`STR010`, `STRPO1` | Inventory batch picker, low-stock reorder alert, goods receipt inspector |
| **Org-Grocery** | 10 | `GRO001`–`GRO010`, `GRORET1` | Order picking queue, crate packing checklist, customer return verification |
| **Learn** | 8 | `LNX01`–`LNX08`, `TCHWK1` | Teacher assignment review interface, interactive quiz timer, Skill Passport |
| **Org-Website** | 7 | `WEB001`–`WEB007` | Visual block page builder, theme selector, SEO preview snippet |
| **Events** | 6 | `EVT001`–`EVT006` | Org-scoped event RSVP list, ticket QR pass, attendee check-in scanner |
| **Spark AI** | 5 | `SPK010`–`SPK014` | Audio waveform visualizer, SmartView floating context pill, citations card |
| **Account** | 4 | `ACC001`–`ACC004` | Multi-account fast switcher, login session revoke prompt, 30-day deletion |
| **Studio** | 3 | `ART001`–`ART003` | Creator media upload progress, rights declaration modal, royalty ledger |
| **Agriculture** | 3 | `AGR001`–`AGR003` | Farm crop seasonal planner, government subsidy status tracker |
| **Community** | 3 | `COM001`–`COM003` | Community discussion threads, verified poll voting card |
| **Org-Pharmacy** | 3 | `MED001`–`MED003` | Prescription drug batch verification, pharmacist sign-off sheet |
| **Connect** | 2 | `JV02`, `JV05` | Discover prompts tablet split-view (JV09), desktop refresh pill (FR05) |
| **Shop** | 1 | `SH10` | Vendor storefront customization banner, featured product showcase |
| **Move** | 1 | `RID008` | Driver active trip telemetry card with live ETA |
| **Work** | 1 | `W18` | Worker gig completion PIN handshake screen |
| **TOTAL** | **180** | — | **Zero screens currently have signed 4-width visual proof approvals** |

---

## 4. Visual Component Status & Regression Risk

### 1. Header Global Navigation (`NAV-001`, `NAV-002`)
- **Approved Sequence:** `HOWDI` logo (acts as Home) $\rightarrow$ `Search` $\rightarrow$ `Ask HOWDI` $\rightarrow$ `Location` $\rightarrow$ `Notifications` $\rightarrow$ `Cart` $\rightarrow$ `HPay` $\rightarrow$ `Profile/My HOWDI`.
- **Status:** Functionally rendered.
- **Visual Defect / Gap:** At 390px, header items wrap aggressively or cause horizontal clipping if notification badges have multi-digit counts. Needs strict CSS `flex-shrink` and ellipsis rules.

### 2. Fixed Center Spark Dock (`DOCK-001`, `DOCK-002`)
- **Approved Sequence:** `Connect` $\rightarrow$ `Shop` $\rightarrow$ `Spark (Elevated Center)` $\rightarrow$ `Move` $\rightarrow$ `Work` $\rightarrow$ `Learn`.
- **Status:** Rendered in `App.jsx`.
- **Visual Defect / Gap:** Spark center button elevation creates a z-index clash with modal backdrops (`useModalFocus`). The dock fails touch target minimum height ($48\text{px}$) when viewed on mobile Safari/Chrome with bottom navigation bars.

### 3. Connect Feed Refresh & Join the Vibe (JV01–JV08, FR01–FR05)
- **Approved Amendments:**
  - `AM-C01-Connect-Home.jpg`: "Join the Vibe" bubble placed immediately after "Your Story".
  - `AM-C03-Story-Viewer.jpg`: Prompt sticker pre-attached with "Join" button.
  - Pull-to-refresh spinner with floating pill `"N new posts"` above dock.
- **Status:** Boards prepared in `Downloads/VISUAL-APPROVAL-BOARDS.md`, but code implementation is partial. Feed currently uses a static list without the cursor refresh pill.

### 4. Kisan Agriculture Journey (`HowdiKisanOnboarding.jsx`)
- **Approved Flow:** Clean card-based onboarding with dual-language toggle (Hindi/English), large touch targets, and high contrast.
- **Status:** Code restored from PR #57 baseline.
- **Visual Defect / Gap:** Missing 1280w and 1440w desktop constraint wrappers; expands excessively on ultra-wide screens.

---

## 5. Visual Acceptance Action Plan

Before any screen is moved from `PROPOSAL` to `APPROVED`:
1. **Automated Visual Regression:** Execute headless Chromium at 390, 768, 1280, and 1440px generating full-page PNGs.
2. **Comparison Matrix:** Compare against approved Figma / board proofs using pixel-diff (threshold: $<0.5\%$ delta).
3. **Formal Ledger Entry:** Update `04-visual-acceptance-ledger.csv` with exact commit SHA, screenshot hash, and Founder timestamp.
