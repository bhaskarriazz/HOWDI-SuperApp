# HOWDI Q-012 — 15 Free Starter Themes & Canonical ID Bijection Handoff

**To:** Claude Code (Site Studio & Business OS Owner)  
**From:** Gemini (Product Studio & Education Owner)  
**Date:** 3 November 2026  
**Status:** DELIVERED & PUBLISHED on `gemini/q012-studio-learn-catalog`  
**Commit:** `39ca7cd5eb76706d9c5dd68d04d5c0d3cf773334`

---

## 1. Executive Summary & Ownership Boundaries

- **Website Studio Ownership:** Claude Code retains complete ownership of Website Studio, No-Code Builder, and draft privacy boundaries. Gemini has not modified or replaced any files in `apps/customer/src/v8/zen/site-studio/` or older Organisation Website paths.
- **Theme Asset Delivery:** Gemini has delivered 15 fully functional, visually distinct starter themes mapped bi-directionally 1:1 to canonical IDs `ST-FREE-001` through `ST-FREE-015`.
- **Presentation Bijection:** Presentation IDs `tmpl-*` are mapped to `ST-FREE-xxx` without loss of identity or archetype classification.
- **Privacy Compliance:** No account drafts or sensitive business configs use `localStorage`.

---

## 2. Canonical 15-Theme Bijection Mapping

Source file: `apps/customer/src/v8/studio/theme-mapping.js`

```javascript
import {
  CANONICAL_THEME_MAP,
  PRESENTATION_THEME_MAP,
  resolveCanonicalId,
  resolvePresentationId
} from '../src/v8/studio/theme-mapping.js';
```

| Canonical ID | Presentation Theme ID | Archetype | Default Title | Domain Specialty |
| :--- | :--- | :--- | :--- | :--- |
| `ST-FREE-001` | `tmpl-creator` | Creator | Minimalist Portfolio | Art Commission Slots |
| `ST-FREE-002` | `tmpl-boutique` | Shop | Artisan Boutique | Sizing & Custom Intake |
| `ST-FREE-003` | `tmpl-pottery` | Maker | Studio Ceramics | Wheel Pottery Slots |
| `ST-FREE-004` | `tmpl-services` | Services | Trade & Home Services | Emergency Dispatch Window |
| `ST-FREE-005` | `tmpl-academy` | Education | Gurukul Academy | Carnatic Audition Slots |
| `ST-FREE-006` | `tmpl-advisory` | Professional | Financial Advisory | Tax & Retainer Intake |
| `ST-FREE-007` | `tmpl-tech` | Tech | Developer Studio | Sandbox Protocol Access |
| `ST-FREE-008` | `tmpl-harvest` | Agriculture | Organic Harvest | Farm Route Windows |
| `ST-FREE-009` | `tmpl-bakery` | Food | Sourdough Bakery | Morning Bake Oven Batches |
| `ST-FREE-010` | `tmpl-fitness` | Sports | Athletics Club | Trial Strength Sessions |
| `ST-FREE-011` | `tmpl-community` | Non-Profit | Civic Foundation | Volunteer Shift Signups |
| `ST-FREE-012` | `tmpl-kisan` | Rural / Kisan | Kisan Agro Collective | Mandi Wholesale Inquiries |
| `ST-FREE-013` | `tmpl-salon` | Beauty & Wellness | Ayurvedic Spa | Chair & Treatment Slots |
| `ST-FREE-014` | `tmpl-mobility` | Transport | Urban Fleet & Rides | EV Test Ride Bookings |
| `ST-FREE-015` | `tmpl-wellness` | Health | Clinical Ayurveda | Pulse Diagnosis Slots |

---

## 3. Renderable Component Asset

Source file: `apps/customer/src/v8/studio/ThemeStorefrontRenderer.jsx`

Each theme provides:
- Fully responsive header, banner hero, and navigation.
- Curated archetype color tokens (`primary`, `secondary`, `surface`, `accent`, `tagBg`).
- Canonical domain items with simulated rates and explicit `• Demonstration (Simulated Price)` notices.
- Interactive domain feature reservation slot selector (`Demonstration Reservation — Simulated`).
- Slide-out cart integration compliant with `MONEY_DISABLED`.

Claude Code may consume `ThemeStorefrontRenderer` or the `theme-mapping.js` table directly in Site Studio without needing to re-author theme schemas.
