# HOWDI — Authoritative Creative Tools Specification & Work Package Handoff
## Corrected Edition: SC04 Visual Status, Circular Persistence Boundaries & Q-013 Visual Status Alignment

**Document ID:** `HOWDI-CREATIVE-TOOLS-FOUNDER-SPEC-20261113-REV2`  
**Date:** 13 November 2026  
**Authority:** HOWDI Founder Review & Execution Directives  
**Lead Specification Architect:** Gemini Antigravity  
**Work Package 1 Owner:** CW2 (`WP-CREATIVE-01 — HowdiImageStudio`)  
**Work Package 2 Owner:** GitHub Copilot (`WP-CREATIVE-02 — CircularNoticeStudio`)  
**Integration & DevOps Owner:** Codex Main  
**Reference Handoffs:**
- GitHub Copilot SC04 Correction Handoff: [PR #87](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/87) (`0aba986d680e07040fb3be372ec0de5b505a18d2`)
- Circular Notice Headless Core Delivery: [Draft PR #85](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/85) (`a08e8551cd35e035fcc719d5e1caa3ffa6b5ba3a`)
- Theme Studio Engine Delivery: [Draft PR #86](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/86) (`869c37538933639a31b3d477795bf3053f8056fd`)
**Status:** RECONCILED SPECIFICATION — DOCUMENTATION ONLY (NO IMPLEMENTATION / NO BACKEND CHANGES)

---

## 1. Executive Summary & Foundational Grounding

Following the Founder's explicit instructions (*"The Founder confirms the existing HOWDI visual system remains mandatory. No replacement designs and no changes to the six canonical pillars"*), this specification establishes the implementation boundaries, visual approval statuses, and integration contracts for the creative tools work packages while correcting prior status discrepancies.

### 1.1 Grounding in Master Sources of Truth
1. **Visual Authority & Strict Design Freeze (`AGENTS.md`):**
   - The approved proof visuals in the Spark Master Tracker remain the sole UI/UX authority.
   - An implementation or screen is "approved" **only** when the Spark Master Tracker (Visual Approval Ledger) records an explicit approval row.
   - Zero alternative designs, no novel color schemes, no unapproved design modernizations, and **zero modifications to the six permanent dock pillars** (`Connect · Shop · Spark · Move · Work · Learn`, with Spark centered and Home accessible via the logo).
   - Every tool nests entirely inside existing, approved sheets, modals, cards, or drawer slots.
2. **Q-013 Theme Studio Visual Boundary Reconciliation:**
   - **Approved Visual Baseline:** Canonical **Zen V2 Classic** (`#1F5AF6` cobalt, `#F3F6FC` page canvas, 18px radius, 14px card spacing) and the High Contrast accessibility mandate (`HIGH_CONTRAST_TOKENS`, WCAG AAA 7:1, MOT-07 reduced motion).
   - **Proposed / Unapproved Presets:** The 28 additional theme presets and screens `S01` to `S11` delivered in PR #86 remain **PROPOSED — PENDING FOUNDER VISUAL APPROVAL**.
   - **Explicit Rule:** Individual preset approval must **never** be inferred from the accessibility mandate alone.
3. **Q-009 Identity Studio Alignment:**
   - Personal backgrounds and brand identity follow the approved schema (`howdi.bg.v1:<owner>`) with client-side metadata stripping, 15 MB safety limits, and offline resilience.
4. **Q-012 / Q-006 Product Studio Containment:**
   - Product Studio (`apps/customer/src/v8/studio/`) presentation engine remains frozen and untouched.
5. **Zero Recurring API Cost Mandate:**
   - All image cropping, rotation, brightness/contrast adjustments, watermarking, letterhead rendering, and WebP compression execute **100% client-side** using HTML5 Canvas 2D, WebGL, OffscreenCanvas, and Web Audio. Zero cloud compute processing fees.

---

## 2. Technical Constraints & Boundary Invariants

To guarantee production safety, user data integrity, and architectural continuity, all implementations under this specification must strictly honor these invariants:

1. **Local Processing Wherever Feasible:**
   - All pixel manipulation, crop calculations, color filters, letterhead compositing, and compression must occur in the client browser via standard HTML5 Canvas 2D and OffscreenCanvas. No round-trip to remote image manipulation servers.
2. **Preserve Originals (Non-Destructive Editing):**
   - When a user loads or edits an image, the raw source file/data URL is retained in component state or IndexedDB draft storage. Edits are applied non-destructively; resetting reverts to the unmodified original.
3. **Avoid Compulsory Quality Loss:**
   - Compression must not be aggressively forced on high-quality assets. If an uploaded image is already within acceptable limits (< 500 KB for standard media, < 1 MB for high-resolution documents), it is preserved at native fidelity.
   - Quality presets: Default WebP quality is set to `0.85`, offering visually lossless compression with significant byte reduction.
4. **Enforce Upload and Resource Limits:**
   - Canvas processing clamps maximum export dimensions to `1280px` on the longest edge for standard feed/product media, and `1350px` for official circulars.
   - Memory footprint is bounded below 45 MB during canvas operations, with explicit cleanup of Object URLs via `URL.revokeObjectURL()` and canvas context clearing.
5. **Strict Standing Holds:**
   - `MONEY_DISABLED = true` remains permanently active across all creative features.
   - Migration `0036` remains strictly on **HOLD**.
   - Strict session isolation: Public identity is exclusively `@public_username`. Raw database user IDs, internal UUIDs, or primary keys are never exposed in UI labels, alt tags, canvas watermarks, or API payloads.
   - Cloudflare deployment authority remains solely with Codex Main. No independent merges or deployments.

---

## 3. Watermark & Verification Policy Correction

In accordance with the Founder's direct correction:

> *"Default a personal branding stamp to the user's public @handle, with an opt-out control. Display official verified badges only when backed by an authoritative verification service; do not simulate or default verified status."*

### 3.1 Policy Enforcement Rules
1. **Public Identity Only:** The watermark text defaults to `@username` using the authenticated user's public handle. Raw database IDs, internal user IDs, email addresses, or phone numbers must **never** be rendered into canvas stamps.
2. **Opt-Out Control:** An explicit toggle (`Stamp my @handle on photo: [ON / OFF]`) must be provided in the export drawer. Users retain full autonomy to export unwatermarked originals.
3. **Zero Simulated Verification:**
   - A blue/gold checkmark badge or "Verified Creator / Verified Merchant" seal may **only** be stamped if `user.isVerified === true` from the authoritative backend session profile.
   - For all standard, guest, or unverified accounts, the verified badge is completely omitted from the canvas layout.
   - Mocking or simulating verified badges is strictly prohibited.

---

## 4. Work Package Decomposition & Ownership

```
+----------------------------------------------------------------------------------------------------+
|                                    CREATIVE TOOLS WORK PACKAGE MAP                                 |
+-------------------+------------------------------------+------------------+------------------------+
| Work Package ID   | Package Name & Focus               | Assigned Owner   | Implementation Branch  |
+-------------------+------------------------------------+------------------+------------------------+
| WP-CREATIVE-01    | HowdiImageStudio (Photo Editing)   | CW2              | cw2/wp-creative-01...  |
| WP-CREATIVE-02    | CircularNoticeStudio (Letterheads) | GitHub Copilot   | bhaskarriazz-circular..|
+-------------------+------------------------------------+------------------+------------------------+
```

---

## 5. Work Package 1: WP-CREATIVE-01 — `HowdiImageStudio`

- **Assigned Owner:** CW2
- **Objective:** Deliver a zero-dependency, non-destructive client-side image editing drawer.
- **Tools:** Crop (Free, 1:1, 4:5, 16:9), Rotate (90° steps), Flip, Exposure/Contrast/Saturation filters, Personal Branding Watermark (`@handle`), and Lossless/WebP Compression.

### 5.1 Host Slots & Touchpoints
1. **Story Creation:** `apps/customer/src/v8/connect/StoryCreateV2.jsx`
2. **Shop Vendor Storefront:** `apps/customer/src/v8/shop/VendorStore.jsx`
3. **Connect Feed Post Creation:** `apps/customer/src/v8/connect/CreateV2.jsx`
4. **Works Service Showcase:** `apps/customer/src/v8/works/ZenWorkWorker.jsx`

### 5.2 Precise Greenfield File Boundaries
CW2's implementation is strictly contained within these non-overlapping, greenfield files:
- `apps/customer/src/components/HowdiImageStudio.jsx` (Modal drawer, UI sliders, canvas viewports)
- `apps/customer/src/components/HowdiImageStudio.css` (Scoped under `.his-*` class namespace)
- `apps/customer/src/components/imageStudioEngine.js` (Pure headless Canvas 2D math, pixel pipeline)
- `apps/customer/tests/howdi-image-studio.test.mjs` (Automated headless unit and filter tests)

---

## 6. Work Package 2: WP-CREATIVE-02 — `CircularNoticeStudio` (Reconciled & Corrected)

- **Assigned Owner:** GitHub Copilot
- **Objective:** Provide headless rendering utilities and specifications for official institutional circular and notice flyer compositing.

### 6.1 Authoritative Screen Status & Visual Correction
1. **SC04 Notice Composer Visual Status:**
   - **SC04 Notice Composer is FOUNDER VISUAL APPROVAL PENDING** per **Visual Approval Ledger Row 32**.
   - It is **NOT** an approved screen. No integrated visual composer may be treated or shipped as approved without explicit Founder sign-off.
2. **Existing CA04 Entry Point Status:**
   - Per **Visual Approval Ledger Row 34**, existing screens **CA04–CA09 / CAD1 are FOUNDER APPROVED (proof)**.
   - CA04's existing "Send notice" entry point is approved; **however, approval of the CA04 entry point does NOT approve the new SC04 composer**.
   - The distinction between the approved plain-text notice flow and the unapproved composer is corroborated by `docs/school/SCHOOL-OS-PRD.md` (lines 142–150) and `docs/school/LAUNCH-READINESS.md` (lines 70–73).

### 6.2 Delivered Headless Scope (PR #85)
- **Delivered Pull Request:** [Draft PR #85](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/85), HEAD `a08e8551cd35e035fcc719d5e1caa3ffa6b5ba3a`.
- **Delivered Files:**
  - `apps/customer/src/v8/zen/learn/circularNoticeCore.js` (Pure headless canvas letterhead layout renderer)
  - `apps/customer/tests/circular-notice-studio.test.mjs` (Automated rendering and payload tests)
- **Delivered Scope Limitation:**
  - PR #85 delivers **only** the isolated headless canvas renderer and unit tests.
  - It is **not** a mounted UI, **not** a visually approved composer, and **not** an integrated or persisted workflow.

### 6.3 Persistence & Backend Authority Boundary (Strict Prohibition)
1. **Circular Media Persistence is NOT Established:**
   - At baseline `aa2d5cbe3859aa23202138f4983971a8739e3ada`, the backend notice route (`backend/school/school-routes-v8.cjs`) calls `createNotice` in `backend/school/school-academics.cjs`.
   - `createNotice` reads **only** plain-text fields (`title`, `body`, `audience`, `target_grade`). It does **NOT** read, store, or persist `mediaData` (circular card image) or `circularMeta` (ref number, issue date, signatory, seal).
   - Listing notices (`listNotices`) does not return circular media or circular metadata.
2. **No Backend or Database Changes Authorized:**
   - Existing plain-text notice draft/publish behavior is strictly separate from circular media storage.
   - **Zero backend route modifications, zero database schema additions, and zero migration scripts are authorized.**
   - Migration `0036` remains on **HOLD**.
   - Circular media persistence, backend publishing contracts, tenant seals, and integrated UI are **NOT ESTABLISHED**.

### 6.4 Headless Interface Definition
```typescript
interface HeadlessCircularRendererOptions {
  institution: {
    name: string;
    affiliation?: string;
    spaceCode?: string;
    isVerified: boolean;
  };
  notice: {
    title: string;
    body: string;
    refNumber?: string;
    issueDate?: string;
    signatoryTitle?: string;
  };
  dimensions?: {
    width: number;  // Default: 1080px (4:5 aspect ratio)
    height: number; // Default: 1350px
  };
}
```

---

## 7. Preserved Creative Backlog

The remaining four high-value tools identified in the gap analysis remain formally preserved in the active backlog for subsequent assignment:

1. **`BrandStampKit` (Business & Personal Branding):**
   - Configurable watermark templates, store logo placement, and contact footers.
   - Strict adherence to the corrected verification policy: `@handle` default with opt-out; verified badges strictly gated on authoritative service validation.
2. **`BeforeAfterStudio` (Works Tradesperson Portfolio Comparator):**
   - Dual-photo interactive split slider (CSS `clip-path` with draggable divider handle) and side-by-side composite exporter for skilled service professionals (carpenters, plumbers, painters).
3. **`VideoTrimStudio` (Connect Vibe 15s Video Clipper & Audio Balancer):**
   - Wires the unwired "Edit" and "Music" steps in `VibeCreateV2.jsx`.
   - Start/end time window slider (up to 15s) and audio gain balancer between source video audio and background music track.
4. **`SparkCreativeGuard` (Client-Side Safe-Zone & Accessibility Validator):**
   - Real-time client-side WCAG AA 4.5:1 contrast analyzer using canvas luminance.
   - 72px dock plate and top header safe-zone overlay guides preventing text occlusion on mobile viewports.

---

## 8. Non-Overlapping File Boundaries Matrix

```
+----------------------+------------------------------------+----------------------------------------+
| Assigned Owner       | Authorized Scope                   | Strict File Boundaries                 |
+----------------------+------------------------------------+----------------------------------------+
| CW2                  | 1. WP-CREATIVE-01 implementation   | - Greenfield files only:               |
|                      |    (HowdiImageStudio)              |   apps/customer/src/components/        |
|                      | 2. Touchpoint integration in:      | - Do NOT touch apps/customer/src/v8/   |
|                      |    StoryCreateV2, VendorStore,     |   studio/ (Product Studio frozen)      |
|                      |    CreateV2, ZenWorkWorker         | - Do NOT touch App.jsx or backend      |
+----------------------+------------------------------------+----------------------------------------+
| GitHub Copilot       | 1. WP-CREATIVE-02 headless core    | - Isolated headless files only:        |
|                      |    (circularNoticeCore.js, PR #85) |   apps/customer/src/v8/zen/learn/      |
|                      | 2. Zero UI mounting or routes      | - Do NOT touch backend or database     |
|                      |    (SC04 is VISUAL HOLD)           | - Do NOT claim circular persistence    |
+----------------------+------------------------------------+----------------------------------------+
| Codex Main           | 1. Sole Cloudflare deployment      | - Maintain MONEY_DISABLED=true         |
|                      | 2. PostgreSQL migrations & schema  | - Maintain migration 0036 on HOLD      |
|                      | 3. Production server routing       | - Maintain session isolation / RLS     |
+----------------------+------------------------------------+----------------------------------------+
```

---

## 9. Functional Acceptance Matrix & Verification Gates

```
+----------------------------------------------------------------------------------------------------+
|                                   FUNCTIONAL ACCEPTANCE GATE MATRIX                                |
+--------+--------------------------+-------------------------------------+--------------------------+
| Gate   | Requirement              | Verification Criteria               | Target Metric            |
+--------+--------------------------+-------------------------------------+--------------------------+
| G-01   | Visual Fidelity          | Pixel and token match against       | 100% token adherence;    |
|        |                          | approved Zen design kit and proofs  | 0 rogue CSS colors       |
+--------+--------------------------+-------------------------------------+--------------------------+
| G-02   | Responsive Verification  | Tested across mandatory viewports:  | 0 horizontal scroll;     |
|        |                          | 390px, 768px, 1280px, 1440px        | 0 text clipping/overlap  |
+--------+--------------------------+-------------------------------------+--------------------------+
| G-03   | Performance & Memory     | 12MP photo crop, filter, and WebP   | Processing time < 250ms; |
|        |                          | compression on standard mobile CPU  | Memory footprint < 45 MB |
+--------+--------------------------+-------------------------------------+--------------------------+
| G-04   | Quality & Non-Destruction| Original source file retained;      | Zero compulsory loss;    |
|        |                          | Reset reverts to raw original       | High fidelity preserved  |
+--------+--------------------------+-------------------------------------+--------------------------+
| G-05   | Watermark Policy         | Stamping defaults to @handle;       | Verified badge 0% shown  |
|        |                          | Verified badges strictly verified   | for unverified users     |
+--------+--------------------------+-------------------------------------+--------------------------+
| G-06   | Zero Regressions         | Verify 6 permanent dock pillars;    | 106/106 existing tests   |
|        |                          | Home header simplification intact   | green; zero regressions  |
+--------+--------------------------+-------------------------------------+--------------------------+
| G-07   | Security & Identity      | Public identity strictly @username; | Raw database user IDs    |
|        |                          | All RLS, privacy & money holds kept | 0% exposed in UI/payloads|
+--------+--------------------------+-------------------------------------+--------------------------+
```

---

## 10. Reconciled Status Summary

- **Specification Document:** `docs/handover/creative-tools/HOWDI-CREATIVE-TOOLS-FOUNDER-SPEC.md`
- **Correction Tracking:** Reconciled with GitHub Copilot handoff [PR #87](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/87) (`0aba986d680e07040fb3be372ec0de5b505a18d2`).
- **SC04 Status:** FOUNDER VISUAL APPROVAL PENDING (Row 32).
- **CA04 Status:** FOUNDER APPROVED entry point (Row 34), does not approve SC04 composer.
- **WP-CREATIVE-02 Status:** Headless core delivered in PR #85; circular persistence / tenant seals / UI integration NOT established.
- **Q-013 Status:** Zen V2 baseline approved; 28 presets & S01–S11 PROPOSED / VISUAL HOLD.
- **Backend / Database Status:** Zero changes authorized; Migration 0036 on HOLD.
