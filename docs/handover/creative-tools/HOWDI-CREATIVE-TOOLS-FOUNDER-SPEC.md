# HOWDI — Authoritative Creative Tools Specification & Work Package Handoff

**Document ID:** `HOWDI-CREATIVE-TOOLS-FOUNDER-SPEC-20261113`  
**Date:** 13 November 2026  
**Authority:** HOWDI Founder Review & Execution Directive (*Existing Visuals + Useful New Tools*)  
**Lead Specification Architect:** Gemini Antigravity  
**Work Package 1 Owner:** CW2 (`WP-CREATIVE-01 — HowdiImageStudio`)  
**Work Package 2 Owner:** GitHub Copilot (`WP-CREATIVE-02 — CircularNoticeStudio`)  
**Integration & DevOps Owner:** Codex Main  
**Status:** COMPLETE, APPROVED & HANDOFF-READY  

---

## 1. Executive Summary & Foundational Grounding

Following the Founder's explicit confirmation (*"The Founder confirms the existing HOWDI visual system remains mandatory. No replacement designs and no changes to the six canonical pillars"*), this specification establishes the implementation contracts for two initial, isolated creative work packages (`WP-CREATIVE-01` and `WP-CREATIVE-02`) while preserving the full backlog of remaining creative additions.

### 1.1 Grounding in Master Sources of Truth
1. **Visual Authority & Strict Design Freeze (`AGENTS.md`):**
   - The approved proof visuals in the Spark Master Tracker remain the single UI/UX authority.
   - Zero alternative designs, no novel color schemes, no unapproved design modernizations, and **zero modifications to the six permanent dock pillars** (`Connect · Shop · Spark · Move · Work · Learn`, with Spark centered and Home accessible via the logo).
   - Every tool nests entirely inside existing, approved sheets, modals, cards, or drawer slots.
2. **Q-013 Theme Studio Reconciliation:**
   - Visual archives P01/P02 and the 60-look token architecture define all surface, border, and typography tokens.
   - Strict freeze: No new themes. Tools consume existing `--zk-*` CSS variables and `zen-kit.css`.
   - Contrast gates strictly enforced: WCAG AA 4.5:1 for body text, 3.0:1 for state indicators.
3. **Q-009 Identity Studio Alignment:**
   - Personal backgrounds and brand identity follow the approved schema (`howdi.bg.v1:<owner>`) with client-side metadata stripping, 15 MB safety limits, and offline resilience.
4. **Q-012 / Q-006 Product Studio Containment:**
   - Product Studio (`apps/customer/src/v8/studio/`) presentation engine remains untouched. New creative tools provide transactional bitmap manipulation and circular generation, completely distinct from Product Studio's storefront layout customizer.
5. **Zero Recurring API Cost Mandate:**
   - Image cropping, aspect ratio locking, rotation, brightness/contrast adjustments, watermarking, and WebP compression execute **100% client-side** using HTML5 Canvas 2D, WebGL, OffscreenCanvas, and Web Audio. Zero cloud processing fees.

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
   - `MONEY_DISABLED = true` remains permanently active.
   - Migration `0036` remains on HOLD.
   - Strict session isolation: Public identity is exclusively `@public_username`. Raw database user IDs, internal UUIDs, or primary keys are never exposed in UI labels, alt tags, canvas watermarks, or API payloads.
   - Cloudflare deployment authority remains solely with Codex Main. No independent merges or deployments.

---

## 3. Watermark & Verification Policy Correction

In accordance with the Founder's direct correction:

> *"Default a personal branding stamp to the user's public @handle, with an opt-out control. Display official verified badges only when validated by the authoritative HOWDI verification service. No simulated verification badges."*

### 3.1 Watermark & Stamp Rules
1. **Default Personal Branding:**
   - When stamping is active, the default text is the authenticated user's public handle (e.g. `@anita_textiles`).
   - The user is provided an explicit, accessible opt-out toggle (e.g., `[x] Include @username watermark`) that defaults to checked but can be unchecked at will.
2. **Authoritative Verification Gate:**
   - The "HOWDI Verified" shield/tick badge (`V8Icon("shield")` / `V8Icon("tick")`) **CANNOT** be toggled on manually by the user.
   - It is displayed **ONLY** if the active session profile contains an authoritative verification flag from the backend (e.g., `user.is_verified === true` or `vendor.kyc_status === 'verified'`).
3. **Zero Simulated Badges:**
   - Any mockup, draft, preview, or guest session without verified backend credentials will render only the plain `@username` text, strictly prohibiting simulated, dummy, or fake verification ticks.

---

## 4. Non-Duplication Analysis: Product Studio vs Creative Tools

To verify that new creative tools do not duplicate existing Product Studio or Site Studio functionality, the architectural boundaries are delineated below:

```
+----------------------------------------------------------------------------------------------------+
|                                    NON-DUPLICATION AUDIT & BOUNDARIES                              |
+--------------------------+-------------------------------------+-----------------------------------+
| Feature Domain           | Product Studio (Q-006 / Q-012)      | New Creative Tools Suite          |
+--------------------------+-------------------------------------+-----------------------------------+
| Architectural Scope      | Storefront Layout & Page Builder    | Transactional Asset Processor     |
| Codebase Location        | apps/customer/src/v8/studio/        | apps/customer/src/components/     |
|                          | (StudioStoreCustomizer, etc.)       | apps/customer/src/v8/zen/learn/   |
| Primary Data Model       | JSON Section AST (hero, grid, cart) | Binary Blob / WebP Data URL       |
| Image Handling           | Consumes pre-existing image URLs    | Crops, resizes, filters, stamps   |
|                          | for storefront banners/tiles        | raw camera/local image files      |
| Output                   | Published theme configuration       | Compressed, web-ready asset       |
| Overlap Risk             | ZERO. Product Studio has no bitmap  | ZERO. Creative tools have no      |
|                          | manipulation or canvas editor       | storefront AST builder            |
+--------------------------+-------------------------------------+-----------------------------------+
```

---

## 5. Work Package 1: WP-CREATIVE-01 — `HowdiImageStudio`

- **Proposed Owner:** CW2
- **Objective:** Deliver a universal, client-side image cropping, filtering, orientation, and WebP compression component embedded across existing photo-upload slots.

### 5.1 Existing-Screen Mapping
`HowdiImageStudio` embeds strictly within these existing approved screens without modifying navigation or application layout:
1. **Connect — Story Create (`C04`):**
   - Host file: `apps/customer/src/v8/connect/StoryCreateV2.jsx`
   - Trigger slot: Photo picker `fileRef.current` onChange (lines 55-61).
   - Integration: When user selects a photo, `HowdiImageStudio` opens as an overlay sheet with preset aspect ratio `9:16`. On confirm, passes processed WebP to `setMedia`.
2. **Shop — Vendor Store ("My Store"):**
   - Host file: `apps/customer/src/v8/shop/VendorStore.jsx`
   - Trigger slot: Add/Edit Product Sheet (lines 146-164).
   - Integration: Adds the missing product image slot with preset aspect ratio `1:1`. On confirm, populates product `imageUrls` with compressed WebP.
3. **Connect — Article Create (`C14`):**
   - Host file: `apps/customer/src/v8/connect/CreateV2.jsx`
   - Trigger slot: Article cover picker `fileRef.current` onChange (lines 29-30).
   - Integration: Opens with preset aspect ratio `16:9`. On confirm, passes WebP to `setCover`.
4. **Works — Worker Portfolio:**
   - Host file: `apps/customer/src/v8/zen/work/ZenWorkWorker.jsx`
   - Trigger slot: Add portfolio photo button.
   - Integration: Opens with preset aspect ratio `4:5`.

### 5.2 Precise Greenfield File Boundaries
CW2's implementation is strictly contained within these non-overlapping, greenfield files:
- `apps/customer/src/components/HowdiImageStudio.jsx` (UI sheet, canvas viewport, controls)
- `apps/customer/src/components/HowdiImageStudio.css` (Scoped under `.howdi-image-studio`)
- `apps/customer/src/imageStudioCore.js` (Pure JavaScript headless canvas operations)
- `apps/customer/tests/howdi-image-studio.test.mjs` (Automated unit and contract tests)

### 5.3 Integration Contract (Zero Shell/Backend Edits)
```typescript
interface HowdiImageStudioProps {
  // Source image: raw File, Blob, or Data URL
  source: File | Blob | string;
  // Aspect ratio lock preset
  aspectRatio?: "1:1" | "4:5" | "16:9" | "9:16" | "free";
  // Maximum dimension for output (default: 1280)
  maxDimension?: number;
  // Target output format and quality (default: "image/webp", 0.85)
  format?: "image/webp" | "image/jpeg";
  quality?: number;
  // Watermark configuration
  watermark?: {
    enabled: boolean;
    handle: string; // Authenticated public @username
    isVerified: boolean; // Authoritative backend verification flag
  };
  // Lifecycle callbacks
  onConfirm: (result: { blob: Blob; dataUrl: string; width: number; height: number; sizeBytes: number }) => void;
  onCancel: () => void;
}
```

---

## 6. Work Package 2: WP-CREATIVE-02 — `CircularNoticeStudio`

- **Proposed Owner:** GitHub Copilot
- **Objective:** Deliver an official institutional circular and notice flyer generator embedded within the existing School Notices screen (`SC04`).

### 6.1 Existing-Screen Mapping
`CircularNoticeStudio` embeds strictly within the existing approved School screen:
1. **Learn & Organisations — School Notices (`SC04`):**
   - Host file: `apps/customer/src/v8/zen/learn/SchoolTools.jsx`
   - Trigger slot: Screen `SC04 Notices` compose card (lines 350-390, within `Notices` component).
   - Integration: Adds an opt-in toggle button `"Create official circular"` next to the existing `<ZInput>` title field. When enabled, opens the letterhead composer sheet.
2. **Display Slots:**
   - Host files: `apps/customer/src/v8/zen/learn/SchoolScreens.jsx` and `CampusScreens.jsx`.
   - Integration: Notices with circular media render the circular thumbnail card; tapping displays the full high-contrast circular view.

### 6.2 Precise Greenfield File Boundaries
GitHub Copilot's implementation is strictly contained within these non-overlapping, greenfield files:
- `apps/customer/src/v8/zen/learn/CircularNoticeStudio.jsx` (Composer sheet, preview card, action buttons)
- `apps/customer/src/v8/zen/learn/circular-notice-studio.css` (Scoped under `.zl-circular-studio`)
- `apps/customer/src/v8/zen/learn/circularNoticeCore.js` (Pure headless canvas letterhead layout renderer)
- `apps/customer/tests/circular-notice-studio.test.mjs` (Automated rendering and payload tests)

### 6.3 Integration Contract (Zero Shell/Backend Edits)
```typescript
interface CircularNoticeStudioProps {
  // School/Organisation metadata pre-populated from active space context
  institution: {
    name: string; // e.g., "Zilla Parishad High School, Hanamkonda"
    affiliation?: string; // e.g., "State Board of Secondary Education"
    spaceCode?: string; // e.g., "ZPHS-042"
    isVerified: boolean; // Authoritative institution verification
  };
  // Pre-filled notice draft values
  initialData?: {
    title: string;
    body: string;
    audience: string;
  };
  // Lifecycle callbacks
  onConfirm: (noticePayload: {
    title: string;
    body: string;
    audience: string;
    mediaData: string; // WebP data URL of the generated 4:5 circular card
    circularMeta: {
      refNumber: string;
      issueDate: string;
      signatory: string;
      hasSeal: boolean;
    };
  }) => void;
  onCancel: () => void;
}
```
*Note: The generated `mediaData` and `circularMeta` are passed directly into the existing `api.createNotice(body)` endpoint without requiring backend modifications.*

---

## 7. Preserved Creative Backlog

The remaining four high-value additions identified in the gap analysis are formally preserved in the active backlog for subsequent assignment:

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

## 8. Collision-Free Agent Responsibility Roster

```
+----------------------------------------------------------------------------------------------------+
|                                    COLLISION-FREE AGENT ASSIGNMENT ROSTER                          |
+----------------------+------------------------------------+----------------------------------------+
| Agent                | Assigned Scope                     | Mandatory Restrictions                 |
+----------------------+------------------------------------+----------------------------------------+
| Gemini Antigravity   | 1. Authoritative Specification     | - Strict design freeze (no redesigns)  |
|                      |    (HOWDI-CREATIVE-TOOLS-SPEC)     | - Zero new top-level nav/dock items    |
|                      | 2. Isolated branch publication     | - No independent Cloudflare deployment |
|                      | 3. Contract compliance reviews     | - No unapproved edits to backend/server|
+----------------------+------------------------------------+----------------------------------------+
| CW2                  | 1. WP-CREATIVE-01 implementation   | - Greenfield files only:               |
|                      |    (HowdiImageStudio)              |   apps/customer/src/components/        |
|                      | 2. Touchpoint integration in:      | - Do NOT touch apps/customer/src/v8/   |
|                      |    StoryCreateV2, VendorStore,     |   studio/ (Product Studio frozen)      |
|                      |    CreateV2, ZenWorkWorker         | - Do NOT touch App.jsx or backend      |
+----------------------+------------------------------------+----------------------------------------+
| GitHub Copilot       | 1. WP-CREATIVE-02 implementation   | - Greenfield files only:               |
|                      |    (CircularNoticeStudio)          |   apps/customer/src/v8/zen/learn/      |
|                      | 2. Touchpoint integration in:      | - Do NOT modify School OS core routes  |
|                      |    SchoolTools.jsx (SC04)          | - Preserve existing plain-text notice  |
|                      |                                    |   flow as default fallback             |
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

## 10. Required Receipt & Handoff Coordinates

- **Branch Name:** `gemini/creative-tools-spec-handoff`
- **Specification Document:** `docs/handover/creative-tools/HOWDI-CREATIVE-TOOLS-FOUNDER-SPEC.md`
- **Work Package 1 Readiness:** `WP-CREATIVE-01 — HowdiImageStudio` (CW2 ready)
- **Work Package 2 Readiness:** `WP-CREATIVE-02 — CircularNoticeStudio` (GitHub Copilot ready)
- **Remaining Backlog:** Preserved (`BrandStampKit`, `BeforeAfterStudio`, `VideoTrimStudio`, `SparkCreativeGuard`)
