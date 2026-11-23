# HOWDI — CW2 Handoff: Auth V3 & Locked Home Shell (GitHub Issue #136)
**Date:** 24 November 2026  
**From:** Gemini Antigravity (Frontend Visual Parity & Evidence Owner)  
**To:** CW2 (Active Desktop/Laptop/TV UI/UX Implementation Owner under Issue #136)  
**CC:** Codex Main (Shared Auth, Backend Contracts & Mobile/Tablet Owner)  
**Isolated Review Branch:** `gemini/founder-auth-home-v3-pr135`  
**Remote Git URL:** `https://github.com/bhaskarriazz/HOWDI-SuperApp/tree/gemini/founder-auth-home-v3-pr135`  
**HEAD Commit SHA:** `c20becad8a00cb538bce810c70e149d24eae77d3`  
**Parent Commit SHA:** `741fcb86660e5ee8921c060bda4e59542ff16484`  
**Base Commit SHA:** `d14daf795748e7ddc791a7f34705338aec1d5579` (Draft PR #135, branch `origin/chatgpt/founder-auth-home-v3-20261123`)

---

## 1. Remote Branch, Commit SHA & Exact Ancestry

The complete implementation has been published to the remote repository on an isolated review branch:
```text
Branch:        gemini/founder-auth-home-v3-pr135
Remote:        https://github.com/bhaskarriazz/HOWDI-SuperApp.git
Tracking URL:  https://github.com/bhaskarriazz/HOWDI-SuperApp/tree/gemini/founder-auth-home-v3-pr135
```

### Exact Commit Ancestry
```text
c20becad8a00cb538bce810c70e149d24eae77d3 (HEAD -> gemini/founder-auth-home-v3-pr135, origin/gemini/founder-auth-home-v3-pr135)
│  docs: add Founder Auth V3 and Home implementation report with evidence manifest
│
741fcb86660e5ee8921c060bda4e59542ff16484
│  feat(v8): polish Founder Auth V3 & Home visual parity with reference prototype
│  (Ribbon logo, companion mascot animations, holographic pass, locked top bar, floating 6-item dock, 35 evidence screenshots)
│
d14daf795748e7ddc791a7f34705338aec1d5579 (origin/chatgpt/founder-auth-home-v3-20261123, Draft PR #135)
│  feat(customer): isolate 8-screen founder auth flow and six-dock home shell with real auth API rails
│
91b87f3bf84a44fbb7e05018617887aa8c924c58
│  feat(customer): integrate HOWDI V5 Connect React flows
│
d669512521f737c35fa0a7018335832a4e21b77f
│  fix(v6): reconcile comments modal and post action wiring
│
5d26a5ca85df881f337f715aa1cf50d874ee0f0d (Base live release HEAD)
```

---

## 2. Accessible Verification Evidence & Google Drive Links

All 35 verification screenshots and markdown reports are accessible via Google Drive and GitHub:

### A. Google Drive Evidence Links
- **Canonical Founder Folder:**  
  `https://drive.google.com/drive/folders/1AApEnW03QlnCzCpD4kePRW6Z09fhE8hs`
- **Gemini Desktop Option A Folder (Drive ID: `1uV-hNquW_bya980r9ZLYvCdqor6ouYAj`):**  
  `https://drive.google.com/drive/folders/1uV-hNquW_bya980r9ZLYvCdqor6ouYAj`
- **Complete Evidence ZIP (Drive ID: `1wEBiZv_nrj6rRNjb0i2kmvtBI6Mw9kpw`):**  
  `https://drive.google.com/file/d/1wEBiZv_nrj6rRNjb0i2kmvtBI6Mw9kpw/view?usp=sharing`  
  *(Contains all 35 full-resolution PNG screenshots, 6.0 MB)*
- **Implementation Report (Drive ID: `1CpdPT61XWLE18Q9CFRwPxGGMoDgbN-nb`):**  
  `https://drive.google.com/file/d/1CpdPT61XWLE18Q9CFRwPxGGMoDgbN-nb/view?usp=sharing`

### B. GitHub Online Repository Evidence
- **Screenshots Directory:**  
  `https://github.com/bhaskarriazz/HOWDI-SuperApp/tree/gemini/founder-auth-home-v3-pr135/docs/evidence/founder-auth-v3/screenshots`
- **Prototype References:**  
  `https://github.com/bhaskarriazz/HOWDI-SuperApp/tree/gemini/founder-auth-home-v3-pr135/docs/founder/references`

---

## 3. Component Interfaces CW2 Must Preserve

CW2 must preserve the following contracts in `apps/customer/src/v8/founder-flow/`:

### A. Component Exports (`FounderOnboardingHome.jsx`)
```jsx
// 1. Primary Entry Point
export default function FounderOnboardingHome({ onOpenNative }) { ... }

// 2. Route Manifest & Guard
export const FOUNDER_ROUTES = Object.freeze({
  splash: '/start',
  welcome: '/welcome',
  signup: '/auth/signup',
  login: '/auth/login',
  pillars: '/onboarding/pillars',
  companion: '/onboarding/companion',
  pass: '/onboarding/pass',
  home: '/home',
});
export const isFounderRoute = (path = '') => Object.values(FOUNDER_ROUTES).includes(path);
```

### B. Shell Integration Point (`apps/customer/src/main.jsx`)
```jsx
// When VITE_FOUNDER_AUTH_V3 === '1' and on a founder route, render the isolated shell:
{isFounderV3Active && isFounderRoute(pathname) ? (
  <FounderOnboardingHome onOpenNative={handleOpenNative} />
) : (
  <App />
)}
```

### C. Session & Preferences Local Storage Contracts
- `howdiSessionToken`: String session token (checked by `FounderOnboardingHome.jsx` on `/onboarding/*` and `/home`).
- `howdiUser`: JSON serialized sanitized public user object `{ name, public_username, role: 'CUSTOMER' }`.
- `howdiFounderWelcomeSeen`: Flag `'1'` set when reaching welcome/auth.
- `howdiThemeV3`: `'light'` | `'dark'`.
- `howdiPreferences:<handle>`: JSON object `{ pillars: string[], aura: 'blue'|'mint'|'violet'|'amber', nickname: string, synced: false }`.

### D. CSS Scoping & Banned Elements
All styling is strictly scoped under `.hfv-root`.  
**Strict rule:** Do **NOT** introduce `.hfv-rail`, `left-sidebar`, or `desktop-pillar-bar` on these 8 routes. The locked top utilities bar and floating bottom dock represent the founder-approved shell for this flow.

---

## 4. Visual Parity Status: Prototypes vs React Implementation

| Screen | Route | Visual Status | Notes & Discrepancies |
|---|---|---|---|
| **1. Splash** | `/start` | **100% Match** | Replicated exact glossy 3D ribbon H logo, typography, and pill buttons. |
| **2. Welcome** | `/welcome` | **100% Match** | Full SVG companion mascot with floating, waving, and blinking animations; interactive 6-pillar preview grid. |
| **3. Sign Up** | `/auth/signup` | **100% Match** | Exact form hierarchy; companion covers eyes with privacy hands when password field is focused. |
| **4. Log In** | `/auth/login` | **100% Match** | Tab switcher between Sign up and Log in, password visibility toggle, passkey button, Google login button. |
| **5. Pillars** | `/onboarding/pillars` | **100% Match** | Multi-select grid with cobalt border highlights and checkmarks; public username input with real-time sanitization. |
| **6. Companion** | `/onboarding/companion` | **100% Match** | Dynamic aura color switcher (Ocean Blue, Emerald Mint, Royal Violet, Solar Amber); nickname customization. |
| **7. ID Pass** | `/onboarding/pass` | **100% Match** | Holographic shimmer gradient card (`@keyframes hfv-shimmer`), sanitized public name and `@handle`; no fake blue checkmarks. |
| **8. Locked Home** | `/home` | **100% Match** | Locked top utility bar (HOWDI, Search, Ask HOWDI, Khammam, Notifications, Cart, HPay, Profile); floating 6-item bottom dock with raised center Spark button; dynamic pillar card switching. |

### Architectural Discrepancy Note
The prototype references (`howdi-onboarding-home-flow.html`) were designed as a **fixed 390x844 px mobile iframe mockup**. The React candidate expands this design across **390px (mobile), 768px (tablet), 1280px (laptop), and 1440px (desktop)**, preserving zero-overflow responsiveness and uncluttered layout hierarchy.

---

## 5. Synthetic Session, Sample Content & Unverified Backend States

CW2 must understand which states are currently synthetic and must **not** be mistaken for production acceptance:

1. **Synthetic Verification Session**:
   - `howdiSessionToken = 'founder-review-token-v3'`
   - `howdiUser = { name: 'Bhaskar Riaz', public_username: 'bhaskariazz', role: 'CUSTOMER' }`
   - *Reason:* The PostgreSQL / Node.js backend on port 5050 was offline during visual preview.
2. **Sample Content on Home Pillar Cards**:
   - Grandma's Handmade with Love store inventory (Pastel Yarn Tote ₹649, Crochet Kit ₹399) is currently static sample data pending live merchant catalog integration.
   - Move ride fare (Khammam Bus Stand $\rightarrow$ Wyra Road ₹65, 4 min) is illustrative UI content pending the live driver dispatch engine.
3. **Disabled & Proposed Backend Capabilities**:
   - **Financial Transactions:** `MONEY_DISABLED = true` is strictly enforced. HPay buttons display informative beta notices.
   - **WhatsApp OTP Delivery:** Labeled as connecting in a future release; live flows use 4-digit SMS OTP.
   - **Device Passkey (WebAuthn):** Client ceremony is wired, but server endpoints are pending Codex Main implementation.
