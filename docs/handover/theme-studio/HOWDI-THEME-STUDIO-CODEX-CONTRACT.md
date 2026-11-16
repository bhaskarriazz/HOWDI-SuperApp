# HOWDI THEME STUDIO — CODEX BACKEND INTEGRATION CONTRACT & SPECIFICATION

**Document Version:** 1.0.0  
**Date:** 13 November 2026  
**Author:** Gemini Antigravity  
**Authority:** HOWDI Founder  
**Integration Authority:** Codex Main  
**Source Branch:** `gemini/q013-theme-studio-engine-20261113`  
**Base Commit:** `aa2d5cbe3859aa23202138f4983971a8739e3ada` (origin/q004/complete-move-integration)  
**Status:** COMPLETE & SOURCE-READY IMPLEMENTATION HANDOFF  

---

## 1. EXECUTIVE SUMMARY & FOUNDER MANDATE

This contract specifies the integration architecture between the frontend **HOWDI Theme Studio** engine and future backend synchronization services managed by Codex Main.

### Core Non-Negotiables & Guardrails
1. **Design System Grounding (AGENTS.md):** Strictly implemented from existing HOWDI screens (`S01` to `S11`) and Zen V2 design tokens. Zero unapproved replacement designs, zero decorative proliferation, zero modifications to the 6-pillar dock shell.
2. **Permanent 6-Pillar Shell Invariant:** The 6 bottom dock pillars (`Connect · Shop · Spark · Move · Work · Learn` with Spark centered and Home via logo) are permanent and immutable. Themes customize surface tones, accent colors, card radii, and spacing, but **never** move Spark, suppress Home, or alter dock pillar order.
3. **Safety Holds:**
   - `MONEY_DISABLED = true` strictly preserved across all payment touchpoints.
   - Migration `0036` remains on **HOLD**.
   - Public `@username` handles only. Zero internal database IDs, UUIDs, or numeric user IDs in client payloads.
4. **Local Processing Priority:** All 22 customization tools, real-time WCAG contrast calculation, and draft autosaving operate 100% on the client device without incurring external cloud or API compute costs.
5. **Account Isolation:** Theme preferences are strictly isolated per account (`howdi.theme.v1:<account>`). Person A’s theme never leaks to Person B upon account switch or logout.

---

## 2. SOURCE FILE INVENTORY

All Theme Studio source code is greenfield, modular, and isolated under `apps/customer/src/v8/zen/theme-studio/`:

| Path | Purpose & Responsibilities |
| :--- | :--- |
| `apps/customer/src/v8/zen/theme-studio/themeTokens.js` | Strict token schema, 8 approved swatches, Contracts A–F, MOT-01..07 motion presets, WCAG 2.1 luminance and AA/AAA contrast math. |
| `apps/customer/src/v8/zen/theme-studio/themeEngineCore.js` | Effective mode resolver (light/dark/system/highContrast), CSS custom properties generator, DOM applicator, and Zen V2 Classic reset. |
| `apps/customer/src/v8/zen/theme-studio/themeCatalogue.js` | Reconciled Q-009/Q-013 catalogue: 16 technical categories, 17 lifestyle collections, 30 named themes, search & category filters. |
| `apps/customer/src/v8/zen/theme-studio/themeStorageAdapter.js` | Account-isolated persistence (`howdi.theme.v1:<account>`), monotonic revision tracking, draft autosave/restore, and XSS-safe JSON import/export. |
| `apps/customer/src/v8/zen/theme-studio/roleThemeAdapters.js` | Appearance tuning for 10 roles (Customer, Creator, Vendor, Worker, Rider, Kisan, Teacher, Learner, School, Business). Enforces strict visual-only invariant (zero RBAC mutation). |
| `apps/customer/src/v8/zen/theme-studio/CrossPillarThemeProvider.jsx` | React context & hook applying CSS custom properties across all 6 pillars while guarding shell invariants. |
| `apps/customer/src/v8/zen/theme-studio/ThemeStudioWorkspace.jsx` | Full 22-tool customization workspace with undo/redo stack (30 deep), real-time WCAG inspector, snapshots, draft recovery, and live preview. |
| `apps/customer/src/v8/zen/theme-studio/ThemePreviewContainer.jsx` | Multi-width preview container supporting 390px, 768px, 1024px, 1280px, and 1440px viewports. |
| `apps/customer/src/v8/zen/theme-studio/ThemeStudioCatalogView.jsx` | S01/S02 catalogue browser with category filter chips, search input, favorites, and preview/apply triggers. |
| `apps/customer/src/v8/zen/theme-studio/ThemeStudioModal.jsx` | Top-level Zen modal sheet integrating Catalogue, Workspace, and Preview into screens S01–S11. |
| `apps/customer/src/v8/zen/theme-studio/ThemeStudioMountAdapter.jsx` | Plug-and-play protected shell adapter allowing Codex Main to mount Theme Studio inside App.jsx without editing protected files. |
| `apps/customer/src/v8/zen/theme-studio/theme-studio.css` | Scoped CSS with complete responsive rules, glassmorphism surfaces, and high-contrast fallbacks. |
| `apps/customer/src/v8/zen/theme-studio/index.js` | Clean public export interface. |

---

## 3. 22-CAPABILITY WORKSPACE MATRIX

The 22 tools authorized by the Founder are implemented end-to-end without stubs:

| Tool # | Tool Name | Scope & Functionality |
| :---: | :--- | :--- |
| **01** | Display Mode Selector | Light, Dark, Auto System, High Contrast (WCAG AAA 7:1) |
| **02** | Primary Accent Palette | 8 approved swatches (HOWDI Cobalt, Royal Indigo, Forest Teal, Vibrant Emerald, Warm Saffron, Deep Rose, Slate Charcoal, Velvet Violet) |
| **03** | Secondary Accent Tint | Chip and interactive highlight tinting (`--z-tile`, `--z-soft`) |
| **04** | Surface Tone & Depth | Pure White, Soft Tint, Dark Blue, OLED Black |
| **05** | Page Background Tone | Zen Mist, Clean White, Navy Night, True Pitch Black |
| **06** | Border Weight & Crispness | Hairline (1px), Standard (2px), High Contrast (3px) |
| **07** | Corner Radius Engine | Card radii (0px sharp to 28px pill) |
| **08** | Card Spacing & Density | Compact (10px), Balanced (14px), Relaxed (18px) |
| **09** | Typography Scale | 90% (Compact), 100% (Standard), 115% (Large) |
| **10** | Typography Character | Standard Inter, Editorial Serif Clarity, Compact Data |
| **11** | Button Shape & Style | Solid Filled, Soft Tinted, Outline Minimal |
| **12** | Icon Contract Style | Contracts A through F (Geometric, Duotone, Minimal, Bold, Playful, Accessible) |
| **13** | Focus Ring Treatment | Cobalt, High-Contrast Black, Warm Amber (WCAG 3:1 indicator) |
| **14** | Interactive Glow Layer | Off (0%), Subtle (12%), Standard (24%), Electric (40%) |
| **15** | Motion Profile Preset | MOT-01 (Standard) through MOT-07 (Reduced Motion), outranked by OS accessibility settings |
| **16** | Protected Shell Lock | Hard visual barrier: Dock (6 pillars) and Home logo are immutable |
| **17** | Real-Time WCAG Inspector | Live AA and AAA contrast ratio evaluator for action, body, and muted text |
| **18** | Interactive Live Preview | Dynamic pillar preview: Home, Connect, Shop, Work, Learn |
| **19** | History Stack (Undo/Redo) | 30-step deep undo and redo state stack |
| **20** | Draft Autosave Engine | Local storage draft autosave with instant crash/reload restoration |
| **21** | Version Snapshots | Save and restore in-session snapshots (v1, v2, v3) |
| **22** | JSON Import / Export | Validated, XSS-guarded `.howdi-theme.json` import/export |

---

## 4. BACKEND API CONTRACT (FOR CODEX IMPLEMENTATION)

When Codex Main establishes cloud synchronization for user appearance preferences, the following endpoints, schema, and security rules MUST be adhered to:

### 4.1. Endpoint Specifications

#### `GET /api/preferences/theme/me`
Fetches the active authenticated user's saved theme preference.
- **Authentication:** Mandatory session cookie (`howdi_session`) or Bearer token.
- **Query Parameters:** None. Never pass user ID in the query string.
- **Success Response (HTTP 200):**
```json
{
  "status": "ok",
  "theme": {
    "schemaVersion": "howdi.theme.schema.v1",
    "id": "custom-theme",
    "name": "My Telangana Harvest",
    "category": "nature-sage",
    "collection": "farm-harvest",
    "modePreference": "system",
    "tokens": {
      "brand": "#15803D",
      "brandHover": "#166534",
      "brandText": "#14532D",
      "pageBg": "#F4F7F2",
      "cardBg": "#FFFFFF",
      "cardBorder": "#DCE5D8",
      "cardBorderSubtle": "#E5EBE2",
      "textPrimary": "#143D1A",
      "textSecondary": "#1E5828",
      "textMuted": "#376E42",
      "accentSoft": "#EAF2E7",
      "accentTile": "#D7E6D3",
      "ok": "#12805C",
      "okSoft": "#E3F6EE",
      "danger": "#C62828",
      "dangerSoft": "#FDECEC",
      "glowBase": "rgba(21, 128, 61, 0.38)",
      "glowRing": "rgba(21, 128, 61, 0.12)",
      "cardRadius": 16,
      "cardSpacing": 14,
      "textScale": 100,
      "iconContract": "standard",
      "motionPreset": "MOT-01"
    },
    "revisionId": "1731481200000-4",
    "updatedAt": "2026-11-13T08:45:00.000Z"
  }
}
```
- **Fallback Response (HTTP 200, if user has no saved theme):**
Returns default `zen-classic` payload with `isDefault: true`.

---

#### `PUT /api/preferences/theme/me`
Persists the authenticated user's theme preference.
- **Authentication:** Mandatory session cookie (`howdi_session`) or Bearer token.
- **Request Headers:** `Content-Type: application/json`
- **Request Body:**
```json
{
  "theme": {
    "schemaVersion": "howdi.theme.schema.v1",
    "id": "custom-theme",
    "name": "My Telangana Harvest",
    "category": "nature-sage",
    "collection": "farm-harvest",
    "modePreference": "system",
    "tokens": { ... },
    "revisionId": "1731481200000-5"
  }
}
```
- **Concurrency & Conflict Guard:**
  If the incoming `revisionId` timestamp is older than the server's currently persisted `revisionId`, the backend MUST return **HTTP 409 Conflict**:
  ```json
  {
    "status": "error",
    "errorCode": "CONCURRENT_MODIFICATION",
    "message": "Theme preference was updated from another device.",
    "currentTheme": { ... }
  }
  ```
- **Validation Guardrails:**
  - Reject requests containing HTML tags (`<script>`, `<iframe>`, `<img>`), CSS expressions, or `javascript:` strings (HTTP 400 `INVALID_PAYLOAD`).
  - Reject unknown token keys (HTTP 400 `UNSUPPORTED_TOKEN_KEY`).
  - Validate all colors with `HEX_COLOR_REGEX` or safe `rgba()`.
  - Clamp `cardRadius` to `0..32`.
  - Clamp `cardSpacing` to `8..24`.
  - Ensure `textScale` is one of `[90, 100, 115]`.
- **Success Response (HTTP 200):**
```json
{
  "status": "ok",
  "revisionId": "1731481200000-5",
  "updatedAt": "2026-11-13T08:45:02.120Z"
}
```

---

### 4.2. Recommended PostgreSQL Persistence Schema

Codex Main may implement the following table schema when activating server synchronization:

```sql
-- Table: user_theme_preferences
-- Managed by: Codex Main
-- Migration Note: Migration 0036 is on HOLD. Do not use 0036.
CREATE TABLE IF NOT EXISTS user_theme_preferences (
    user_id UUID NOT NULL PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme_id VARCHAR(64) NOT NULL DEFAULT 'zen-classic',
    theme_name VARCHAR(64) NOT NULL DEFAULT 'Zen V2 Classic',
    category VARCHAR(48) NOT NULL DEFAULT 'zen-classic',
    collection VARCHAR(48) NOT NULL DEFAULT 'everyday',
    mode_preference VARCHAR(16) NOT NULL DEFAULT 'system',
    tokens_json JSONB NOT NULL,
    revision_id VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_theme_pref_updated ON user_theme_preferences(updated_at);
```

---

## 5. DEVICE VS. ACCOUNT BOUNDARY

Certain settings must **never** sync across devices, as they depend on physical hardware:

| Setting | Boundary | Rationale |
| :--- | :--- | :--- |
| `themeTokens` (Colors, Radius, Spacing) | **Account Scoped** | User's visual personal identity follows them across logins. |
| `modePreference` (Light / Dark / Auto) | **Account Scoped** | Primary styling preference. |
| `textScale` (90%, 100%, 115%) | **Device Scoped** | Dependent on physical screen size and DPI. Kept in `howdi.theme.device.v1`. |
| `reducedMotion` (MOT-07 override) | **Device Scoped** | Dependent on OS accessibility setting and device GPU power. |
| `lowPowerMode` | **Device Scoped** | Dependent on physical battery status. |

---

## 6. PROTECTED SHELL MOUNT ADAPTER FOR CODEX MAIN (`ThemeStudioMountAdapter.jsx`)

To integrate Theme Studio into the canonical customer shell (`App.jsx`) without mutating protected navigation, Codex Main may import and use the dedicated mount adapter:

```jsx
import ThemeStudioMountAdapter from "./v8/zen/theme-studio/ThemeStudioMountAdapter.jsx";

// Inside App.jsx:
<ThemeStudioMountAdapter
  accountRef={currentUser?.username || "me"}
  open={themeStudioOpen}
  onClose={() => setThemeStudioOpen(false)}
>
  {/* Existing App.jsx UI */}
</ThemeStudioMountAdapter>
```

### Operational Screen Map Provided by the Adapter:
- **S01:** Catalogue Browse & Hero Spotlight
- **S02:** Category Filter View (16 Technical Categories)
- **S03:** Theme Detail Inspector (Token swatches, contrast evaluator, sample cards)
- **S04:** Responsive Multi-Width Preview Ladder (390px, 768px, 1024px, 1280px, 1440px)
- **S05:** Apply / Cancel Action with instant Rollback Undo Banner
- **S06:** Full 22-Tool Customizer Workspace
- **S07:** My Themes & Local Autosaved Draft Slots
- **S08:** Instant Restore Zen V2 Classic Baseline Action
- **S09:** Motion Profiles & Reduced Motion Selector (MOT-01..07)
- **S10:** Undo/Redo (30-step deep) and Snapshot Drawer (Tools 19 & 21) *(Premium entitlements remain deactivated)*
- **S11:** Validated JSON Import / Export with XSS Sanitization & Fallback (Tool 22)

---

## 7. VERIFICATION EVIDENCE & AUDIT SUMMARY

### Automated Test Suite (33/33 Tests Passing)
All tests run via `node --test apps/customer/tests/theme-studio/*.test.mjs`:
- `theme-tokens-contrast.test.mjs`: 8 tests (token freezes, swatches, icon contracts, WCAG luminance math).
- `theme-engine-lifecycle.test.mjs`: 8 tests (mode resolution, CSS custom properties, DOM mutation, reset engine, reduced motion).
- `theme-storage-isolation.test.mjs`: 7 tests (Account A vs B isolation, switch purge, monotonic revisions, XSS rejection, export round-trip).
- `theme-catalogue-roles.test.mjs`: 7 tests (16 categories, 17 collections, 30 named themes, search/filters, role appearance adapters, RBAC immutability).
- `theme-site-studio-compatibility.test.mjs`: 3 tests (Q-012/Q-013 bridge, template mappings, CSS variable alignment).

### Production Build
Executed: `npm --prefix apps/customer run build`
Result: **Zero errors, built in 12.88s**. 358 modules transformed.

### Playwright Headless Responsive Captures (16 Proofs)
Captured at standard visual-approval widths: 390px, 768px, 1024px, 1280px, 1440px.
Stored in `docs/evidence/theme-studio/`:
```
93238C949226FD6D1AD906563503DCE83C95B0A5F7738110A9D4EF18BE544F57  theme-catalog-1024px.png
EA98196C1F1759F7C6865D5E05A3F7A2CA0BDEDEAC59481B30A1CEBECC9BB640  theme-catalog-1280px.png
27EEF1B45D0E85569AF67D67BF0C2338ED5A28EEE8875B6789DE57B135960D47  theme-catalog-1440px.png
21C947689C33E65336F9BAA4199F09E6548D729C0A15495FB54DF6E02E6E491D  theme-catalog-390px.png
EC0E7762C95AF394FF9740E8ACBB518C130A2B48D335F3AE9A926D90515262A2  theme-catalog-768px.png
6887895333EC44DB4EBF6B8F428C7686535A6C1D4AC1486413A0198F8CDB8689  theme-preview-1024px.png
7F567AA3A263A0FFB517BB2E89626E9E2E44D8A20A647FFC3CF873C9C876B7E3  theme-preview-1280px.png
EBA99D708E98E92B76E1DF20B64B49B4BAC8C6C7B82CFB7DDD58F0ACC2A0FD6F  theme-preview-1440px.png
1C55E619E686E0D2EEEB695ACAA4161A96F9B46292380C1233B30661F1108D20  theme-preview-390px.png
2B1D67CAA0DF04508412A832763507E884A351F8F234CA8320F0E145EA98C3C8  theme-preview-768px.png
6ABE429C430D7B0C6EC3DDEBA616924602E8903273281E2C035E294CF884D269  theme-workspace-1024px.png
013F6892412EE7F82343A98C88E9BF51984AE44E4D6B49F8B7CB9D6EAE7EC47E  theme-workspace-1280px.png
833061D3EEDB7FE56EF4A786BF5AD0C49684ADCC84794E68B22860E6E64382F5  theme-workspace-1440px.png
5C83F26DEF8EDF3EEFEE236CFD65684B69F3B5147A763F10395F5744394F593D  theme-workspace-390px.png
3BA51339B66CAE3CACFD880D37EA43285D588EB60A066A44E8482752720DEBCA  theme-workspace-768px.png
127E4A65C98C42E2B81446AB4FBCFCB651DB1B5B8A3249287FD2E2F54B6A36FE  theme-workspace-dark-1280px.png
```

---
*Signed and delivered for Codex Main integration by Gemini Antigravity.*
