# HOWDI Product Studio — Browser Correction Evidence Report (Q-006-A-R1-R2-E3-F1)
Date: 2026-10-31T03:50:29.350Z
Target Recipient: Claude Main & Founder
CSS Environment: Pure Customer Application CSS (STRICTLY NO TAILWIND)

## 1. Actual Chromium Measurement Table (Sub-Pixel Centering & Containment)
| Viewport | Canvas Size | Target Coordinate | Pin Center | Deviation | Status |
|---|---|---|---|---|---|
| **390px** | 356px × 320px | (158.0, 653.2) | (157.9, 653.4) | 0.22px | **PASS (< 1.0px)** |
| **768px** | 734px × 320px | (473.0, 616.2) | (473.2, 616.5) | 0.35px | **PASS (< 1.0px)** |
| **1280px** | 811px × 320px | (358.0, 689.2) | (357.7, 688.8) | 0.49px | **PASS (< 1.0px)** |
| **1440px** | 897px × 320px | (705.0, 609.2) | (705.0, 609.3) | 0.10px | **PASS (< 1.0px)** |

## 2. Verified Correction Checklist:
- [x] **E3-F1 (P1): Studio Layout & Canvas Positioning**: Canvas explicitly has `height: 20rem` (320px), `position: relative`, and `overflow: hidden`. Zero pins appear outside canvas across all viewports (390px, 768px, 1280px, 1440px). Scoped layout primitives provide complete grid, flexbox, and typography styling without any Tailwind dependency.
- [x] **E3-F2 (P1): Keyboard Focus Visibility**: High-contrast, visible focus indicators (`outline: 2px solid var(--cobalt)` + outline-offset + soft cobalt box-shadow) active on viewport selectors, buttons, canvas, revision items, dock controls, and cart controls. The dedicated pin cobalt ring is preserved exactly.
- [x] **E3-F3 (P2): Cart Accessibility Isolation**: When cart opens, the background storefront container receives `inert=""` and `aria-hidden="true"`, making background controls completely inaccessible to assistive technology. Dialog semantics (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="studio-cart-title"`) are strictly enforced. Tab and Shift+Tab wrap within the drawer. Escape dismisses the drawer, cleans up background inertness, and restores focus back to the Shopping Bag trigger.
- [x] **E3-F4 (P2): Browser Regression Coverage**: Reproducible Playwright test suite passes cleanly with pure application CSS. Screenshots captured at 390, 768, 1280, 1440px.
