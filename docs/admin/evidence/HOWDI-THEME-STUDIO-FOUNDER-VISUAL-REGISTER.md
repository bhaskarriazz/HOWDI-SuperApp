# HOWDI | Q-013 THEME STUDIO | FOUNDER VISUAL APPROVAL REGISTER & PROVENANCE RECONCILIATION

**Date:** 13 November 2026  
**Document ID:** `HOWDI-THEME-STUDIO-FOUNDER-VISUAL-REGISTER.md`  
**Target Evidence Worktree:** `evidence/q013-theme-studio-visual-approval-package`  
**Committed Engine Package:** Draft PR #86 (`gemini/q013-theme-studio-engine-20261113` @ `869c37538933639a31b3d477795bf3053f8056fd`)  
**Creative Tools Spec Correction:** Draft PR #88 (`gemini/sc04-creative-tools-spec-correction-20261113` @ `69f8d6cb095f17086f87b4445caa8d7e737c5c6b`)  
**Evidence Draft PR:** #89 (`evidence/q013-theme-studio-visual-approval-package`)  
**Visual Authority:** HOWDI Founder  
**Final Status:** EVIDENCE DELIVERED / PROVENANCE RECONCILIATION REQUIRED / FOUNDER VISUAL DECISIONS PENDING  

---

## 1. Visual Provenance & Screen ID Reconciliation

Per the Founder Directive, this register resolves all screen mapping discrepancies and establishes the strict three-way provenance across:
1. The **Original Q-013 P01/P02 Screen Specification**;
2. The **Earlier Q-013 Implementation Mapping** (PR #86 React components); and
3. The **Spark Master Tracker Visual Approval Ledger**.

### Evidence Classification Rules
Every image in this package is strictly classified into one of three categories:
- **[ACTUAL]**: An actual capture of the committed PR #86 component in production layout. *(Note: None of the screens are currently wired into production App.jsx, as integration is prohibited prior to Founder approval)*.
- **[HARNESS]**: A separate demonstration harness rendering the committed PR #86 components, styles (`theme-studio.css`), tokens (`themeTokens.js`), and catalogue (`themeCatalogue.js`) in headless Chromium.
- **[MOCKUP]**: A reconstructed visual mockup representing an auxiliary proposed flow.

---

## 2. Reconciled S01–S11 Screen Decision & Provenance Matrix

| Screen ID | P01/P02 Specification Reference | Earlier Implementation Mapping | Committed PR #86 Source Component | Discrepancy Correction & Evidence Classification | Tracker Status | Founder Visual Decision (Choose One) | Founder Review Notes |
| :---: | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **S01** | **Appearance / Your look**<br>Main entry surface and settings entrance into Theme Studio. (Held proposal D-3). | **Theme Studio entry trigger from Role Center & Settings drawer.** | `ThemeStudioCatalogView.jsx + ThemeStudioModal.jsx` | **Reconciled: S01 serves as the top-level catalogue home and appearance entry surface.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px, 1440px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S02** | **Choose your style**<br>Browse and filter themes across categories, occasions, and moods. | **Category browse grid across 16 thematic categories.** | `ThemeStudioCatalogView.jsx (Category chips, filters, grid)` | **Reconciled: S02 is the categorized theme browse view across 16 technical categories.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px, 1440px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S03** | **Theme detail**<br>Detailed theme inspector showing typography scale, token swatches, WCAG contrast score, and live preview. | **Theme detail sheet with live token swatches & WCAG compliance.** | `ThemeStudioCatalogView.jsx detail sheet + themeTokens.js contrast evaluator` | **Reconciled: S03 is the theme detail inspector with real-time WCAG AA/AAA scoring.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S04** | **Live preview**<br>Multi-width preview ladder across 390, 768, 1024, 1280, and 1440px viewports. | **ThemePreviewContainer.jsx multi-width preview container.** | `ThemePreviewContainer.jsx (Responsive multi-viewport container)` | **CORRECTION APPLIED: S04 is restored as Live Preview Container. Collection bundles belong under S01/S02 catalogue flows.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S05** | **Apply / Cancel**<br>Confirmation dialog before activating theme; supports instant cancel and rollback. (Held proposal D-3). | **Apply / Cancel confirmation dialogue with token rollback.** | `ThemeStudioModal.jsx (applyTheme and onClose rollback handlers)` | **CORRECTION APPLIED: S05 is restored as Apply / Cancel Action. Search & filter is a sub-tool of S01/S02 catalogue.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S06** | **Customize**<br>22-capability customization workspace canvas with real-time controls. | **ThemeStudioWorkspace.jsx 22-tool workspace.** | `ThemeStudioWorkspace.jsx (22 Tools canvas)` | **CORRECTION APPLIED: S06 is restored as Customize (22-Tool Workspace). Favorites tray is a drawer component inside S02/S06.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S07** | **My Themes**<br>User saved custom themes, draft slots, and local customizations. | **Custom theme draft autosave & saved slots (Tool 20).** | `ThemeStudioWorkspace.jsx (Tool 20 draft save/load) + themeStorageAdapter.js` | **CORRECTION APPLIED: S07 is restored as My Themes / Saved Draft Slots.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px, 1440px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S08** | **Restore Zen V2 Classic**<br>Instant safety reset restoring the golden Zen V2 Classic baseline across all pillars. | **Safety reset button restoring Zen V2 Classic.** | `themeEngineCore.js (resetToZenClassic) + ThemeStudioWorkspace.jsx Reset action` | **CORRECTION APPLIED: S08 is restored as Restore Zen V2 Classic. Cross-pillar preview is an integrated tool (Tool 18) inside S06.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S09** | **Motion preferences**<br>Reduced motion guardrail and MOT-01 through MOT-07 velocity/damping presets. | **Motion profiles selector (Tool 15) with system reduced motion override.** | `ThemeStudioWorkspace.jsx (Tool 15) + themeTokens.js (MOTION_PRESETS)` | **CORRECTION APPLIED: S09 is restored as Motion Preferences. Token inspector is Tool 22 (S11).**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S10** | **Future premium entitlement state / Snapshot Drawer**<br>P02: Future premium state. Earlier Implementation Mapping: Snapshot & History Drawer (Tool 19 Undo/Redo & Tool 21 Snapshots). | **Snapshot & History Drawer (Tool 19 30-step history + Tool 21 snapshot slots).** | `ThemeStudioWorkspace.jsx (Tool 19 history stack + Tool 21 snapshots)` | **CORRECTION APPLIED PER FOUNDER DIRECTIVE: S10 is reconciled to Snapshot & History Drawer. Preserved capture represents Tool 19/21 undo/redo and snapshot state.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| **S11** | **Unavailable / fallback state / JSON Import-Export**<br>P02: Unavailable/fallback state. Earlier Implementation Mapping: JSON Import / Export & Safe Fallback Validator (Tool 22). | **JSON Import / Export (Tool 22) with XSS guard and fallback to Zen Classic.** | `ThemeStudioWorkspace.jsx (Tool 22 JSON Import/Export) + themeStorageAdapter.js` | **CORRECTION APPLIED PER FOUNDER DIRECTIVE: S11 is reconciled to JSON Import / Export & Safe Mode Fallback. Preserved capture represents Tool 22 schema validation and fallback.**<br><br>Evidence Classification: **[HARNESS]** _Separate demonstration harness using committed components_<br>Viewports: `390px, 768px, 1280px` | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |

---

## 3. Theme Presets Decision Matrix (30 Themes)

### 3.1 Baseline Themes (Golden Baseline vs Accessibility Mandate)

| Theme ID | Name | Category | Primary Light / Dark Accents | WCAG Ratio | Current Approval Status | Founder Visual Decision (Choose One) | Notes & Boundary |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `zen-classic` | Zen Classic | Baseline | `#1F5AF6` / `#3C82FF` | 15.8:1 / 14.2:1 (AAA) | `APPROVED BASELINE` | [x] APPROVED BASELINE | Golden application default (V16.6K2). Immutable reference. |
| `high-contrast` | High Contrast Safe | Accessibility | `#000000` / `#FFFF00` | 21.0:1 / 21.0:1 (AAA) | `PROPOSED` (Accessibility Mandate) | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | Accessibility requirement is mandatory, but specific preset visual styling requires Founder sign-off. |

### 3.2 Proposed Theme Presets (28 Presets Requiring Founder Decision)

All 28 proposed theme presets remain strictly **PROPOSED** and unapproved by the tracker:

| Theme ID | Name | Category | Primary Light / Dark Accents | WCAG Min Ratio | Tracker Status | Founder Visual Decision (Choose One) | Founder Review Notes |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| `amoled-black` | **AMOLED Deep Night**<br>[`Light`](../../evidence/theme-studio/presets/preset-amoled-black-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-amoled-black-dark.png) | amoled-pure | `#1F5AF6` / `#3B82F6` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `liquid-glass` | **Liquid Glass**<br>[`Light`](../../evidence/theme-studio/presets/preset-liquid-glass-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-liquid-glass-dark.png) | liquid-glass | `#2563EB` / `#60A5FA` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `editorial` | **Editorial Gazette**<br>[`Light`](../../evidence/theme-studio/presets/preset-editorial-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-editorial-dark.png) | editorial | `#1E3A8A` / `#93C5FD` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `anniversary-glow` | **Anniversary Glow**<br>[`Light`](../../evidence/theme-studio/presets/preset-anniversary-glow-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-anniversary-glow-dark.png) | solar-saffron | `#A8702A` / `#F59E0B` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `exam-focus` | **Exam Focus**<br>[`Light`](../../evidence/theme-studio/presets/preset-exam-focus-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-exam-focus-dark.png) | nature-sage | `#0F766E` / `#2DD4BF` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `cyber-arena` | **Cyber Arena**<br>[`Light`](../../evidence/theme-studio/presets/preset-cyber-arena-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-cyber-arena-dark.png) | neon-cyber | `#EA580C` / `#FF6A2B` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `forever-love` | **Forever Love**<br>[`Light`](../../evidence/theme-studio/presets/preset-forever-love-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-forever-love-dark.png) | crimson-deep | `#BE123C` / `#FB7185` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `farm-harvest` | **Kisan Harvest**<br>[`Light`](../../evidence/theme-studio/presets/preset-farm-harvest-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-farm-harvest-dark.png) | nature-sage | `#15803D` / `#4ADE80` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `monsoon-blue` | **Monsoon Mist**<br>[`Light`](../../evidence/theme-studio/presets/preset-monsoon-blue-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-monsoon-blue-dark.png) | vibrant-cobalt | `#0284C7` / `#38BDF8` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `artisan-craft` | **Artisan Terracotta**<br>[`Light`](../../evidence/theme-studio/presets/preset-artisan-craft-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-artisan-craft-dark.png) | solar-saffron | `#C2410C` / `#FB923C` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `velvet-indigo` | **Velvet Royal**<br>[`Light`](../../evidence/theme-studio/presets/preset-velvet-indigo-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-velvet-indigo-dark.png) | velvet-indigo | `#6D28D9` / `#A855F7` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `sports-energy` | **Energy Crimson**<br>[`Light`](../../evidence/theme-studio/presets/preset-sports-energy-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-sports-energy-dark.png) | crimson-deep | `#DC2626` / `#F87171` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `corporate-clean` | **Workplace Slate**<br>[`Light`](../../evidence/theme-studio/presets/preset-corporate-clean-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-corporate-clean-dark.png) | steel-zinc | `#334155` / `#94A3B8` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `local-bazaar` | **Local Bazaar**<br>[`Light`](../../evidence/theme-studio/presets/preset-local-bazaar-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-local-bazaar-dark.png) | solar-saffron | `#D97706` / `#FBBF24` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `medical-care` | **Clinic & Care**<br>[`Light`](../../evidence/theme-studio/presets/preset-medical-care-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-medical-care-dark.png) | forest-teal | `#0D9488` / `#2DD4BF` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `travel-horizon` | **Travel Horizon**<br>[`Light`](../../evidence/theme-studio/presets/preset-travel-horizon-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-travel-horizon-dark.png) | vibrant-cobalt | `#0284C7` / `#38BDF8` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `filmy-star` | **Filmy Cinema**<br>[`Light`](../../evidence/theme-studio/presets/preset-filmy-star-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-filmy-star-dark.png) | velvet-indigo | `#7C3AED` / `#A78BFA` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `wellness-calm` | **Mindful Wellness**<br>[`Light`](../../evidence/theme-studio/presets/preset-wellness-calm-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-wellness-calm-dark.png) | pastel-warm | `#EA580C` / `#FB923C` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `pastel-breeze` | **Pastel Breeze**<br>[`Light`](../../evidence/theme-studio/presets/preset-pastel-breeze-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-pastel-breeze-dark.png) | pastel-warm | `#8B5CF6` / `#A78BFA` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `midnight-slate` | **Midnight Slate**<br>[`Light`](../../evidence/theme-studio/presets/preset-midnight-slate-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-midnight-slate-dark.png) | midnight-slate | `#475569` / `#94A3B8` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `forest-emerald` | **Forest Emerald**<br>[`Light`](../../evidence/theme-studio/presets/preset-forest-emerald-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-forest-emerald-dark.png) | forest-teal | `#059669` / `#34D399` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `solar-marigold` | **Solar Marigold**<br>[`Light`](../../evidence/theme-studio/presets/preset-solar-marigold-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-solar-marigold-dark.png) | solar-saffron | `#CA8A04` / `#FACC15` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `ruby-crimson` | **Ruby Crimson**<br>[`Light`](../../evidence/theme-studio/presets/preset-ruby-crimson-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-ruby-crimson-dark.png) | crimson-deep | `#B91C1C` / `#EF4444` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `steel-industrial` | **Steel Precision**<br>[`Light`](../../evidence/theme-studio/presets/preset-steel-industrial-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-steel-industrial-dark.png) | steel-zinc | `#4B5563` / `#9CA3AF` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `cyber-matrix` | **Cyber Matrix**<br>[`Light`](../../evidence/theme-studio/presets/preset-cyber-matrix-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-cyber-matrix-dark.png) | neon-cyber | `#16A34A` / `#22C55E` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `monochrome-pro` | **Monochrome Minimal**<br>[`Light`](../../evidence/theme-studio/presets/preset-monochrome-pro-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-monochrome-pro-dark.png) | monochromatic | `#18181B` / `#FAFAFA` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `nature-meadow` | **Nature Meadow**<br>[`Light`](../../evidence/theme-studio/presets/preset-nature-meadow-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-nature-meadow-dark.png) | nature-sage | `#65A30D` / `#A3E635` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |
| `electric-cobalt` | **Electric Cobalt**<br>[`Light`](../../evidence/theme-studio/presets/preset-electric-cobalt-light.png) · [`Dark`](../../evidence/theme-studio/presets/preset-electric-cobalt-dark.png) | vibrant-cobalt | `#2563EB` / `#60A5FA` | > 4.5:1 (AA) | `PROPOSED` | [ ] APPROVE<br>[ ] CORRECTION REQUIRED<br>[ ] HOLD | _Pending Founder Review_ |

---

## 4. Offline ZIP Usability & Directory Hierarchy Architecture

### Offline ZIP Verification
The offline package `HOWDI-THEME-STUDIO-FOUNDER-VISUAL-PACKAGE.zip` has been verified to open offline with all 109 screenshots intact when extracted:

```
HOWDI-THEME-STUDIO-FOUNDER-VISUAL-PACKAGE/
├── admin/
│   └── evidence/
│       ├── HOWDI-THEME-STUDIO-FOUNDER-VISUAL-GALLERY.html  <-- Open this file in any browser
│       └── HOWDI-THEME-STUDIO-FOUNDER-VISUAL-REGISTER.md
└── evidence/
    └── theme-studio/
        ├── SHA256SUMS-VISUAL-APPROVAL-PACKAGE.txt
        ├── screens/
        │   ├── s01-390px-light.png ... s11-1280px-light.png (49 images)
        └── presets/
            ├── preset-zen-classic-light.png ... (60 images)
```

### Standalone HTML Dependency Clarification
- The standalone HTML gallery file (`HOWDI-THEME-STUDIO-FOUNDER-VISUAL-GALLERY.html`) utilizes relative URI references (`../../evidence/theme-studio/screens/...` and `../../evidence/theme-studio/presets/...`).
- **Requirement:** Opening the HTML gallery in an offline environment **requires the accompanying image directory tree** as structured above. If the HTML file is downloaded or opened in isolation (e.g., in a standalone Downloads folder without the sibling `evidence/theme-studio/` folder), image tags cannot resolve.
- Extracting the complete ZIP archive preserves this exact relative hierarchy, ensuring that all 109 screenshots render offline without network access.

---

## 5. Architectural Guardrails & Invariants Maintained

1. **Zero Source / Schema Mutations:** PR #86 (`869c375`) and PR #88 (`69f8d6c`) remain untouched. Migration `0036` on HOLD.
2. **Permanent Six Navigation Pillars Preserved:** Bottom navigation dock strictly maintains: `Connect · Shop · Spark · Move · Work · Learn`. Home accessed exclusively via top HOWDI logo.
3. **Financial Invariants:** `MONEY_DISABLED = true` strictly enforced across all preview components and token studios.
4. **Client-Side Safe Mode:** Corrupt or missing token JSON triggers instant fallback to Zen Classic.

---
**STATUS:** EVIDENCE DELIVERED / PROVENANCE RECONCILIATION REQUIRED / FOUNDER VISUAL DECISIONS PENDING  
**SUBMITTED BY:** Gemini Antigravity  
**DATE:** 13 November 2026
