# Q-011 visual correction evidence

**Branch:** `cw2/q011-visual-corrections-20261128`

**Compared baseline:** `fa406e3287cdad9d6452dd5a6fd367d0ccc42c7b`

**Status:** visual review pending; not Founder-approved; not authenticated payment acceptance.

This package contains before/after Chromium viewport captures for the actual P02 Membership comparison, P03 Checkout availability, P04 Membership record, B03 Boost budget/duration, and B05 Boost confirmation React components. They were mounted directly in an isolated Vite review harness, not in the integrated Customer shell. Each group has 390×844, 768×1024, 1280×900 and 1440×900 captures in Light and Dark modes (40 before + 40 after). Every browser capture uses the visible `synthetic API fixture` marker. Fixtures represent a canonical catalog with no prices/benefits finalized and an account with no membership record; no payment provider or authenticated account was used.

## Selected before/after comparisons

### P02 — Membership comparison, desktop Light

| Before | After |
| --- | --- |
| ![Before P02 desktop Light](before/P02-1440-light-before.png) | ![After P02 desktop Light](after/P02-1440-light-after.png) |

### P02 — Membership comparison, desktop Dark

| Before | After |
| --- | --- |
| ![Before P02 desktop Dark](before/P02-1440-dark-before.png) | ![After P02 desktop Dark](after/P02-1440-dark-after.png) |

### P04 — Membership record, mobile Light

| Before | After |
| --- | --- |
| ![Before P04 mobile Light](before/P04-390-light-before.png) | ![After P04 mobile Light](after/P04-390-light-after.png) |

### P04 — Membership record, mobile Dark

| Before | After |
| --- | --- |
| ![Before P04 mobile Dark](before/P04-390-dark-before.png) | ![After P04 mobile Dark](after/P04-390-dark-after.png) |

### B03 — Boost budget and moderation duration, tablet Light

| Before | After |
| --- | --- |
| ![Before B03 tablet Light](before/B03-768-light-before.png) | ![After B03 tablet Light](after/B03-768-light-after.png) |

### B05 — Boost confirmation, mobile Light

| Before | After |
| --- | --- |
| ![Before B05 mobile Light](before/B05-390-light-before.png) | ![After B05 mobile Light](after/B05-390-light-after.png) |

### P03 — Checkout availability preview, desktop Dark

| Before | After |
| --- | --- |
| ![Before P03 desktop Dark](before/P03-1440-dark-before.png) | ![After P03 desktop Dark](after/P03-1440-dark-after.png) |

## Correction summary

- **P02:** canonical Member, Plus and Premium records remain sourced from the existing catalog; the cards now share a three-column desktop grid and aligned action baseline. Repetitive per-card empty-benefit messaging and oversized disabled buttons were removed. Missing benefit data is disclosed once.
- **P04:** server-returned status/history are separated from entitlement claims. Mobile hierarchy is compact; unavailable plan and renewal actions are informational, not giant disabled controls.
- **B03:** removed nonfunctional budget +/- controls. Budget is clearly unavailable. The selectable duration is explicitly a moderation-review preference and does not schedule or buy advertising.
- **B05:** removed the misleading HPay default/Change selector. UPI, cards and net banking are shown only as noninteractive examples subject to provider approval/capability. Razorpay/Cashfree are identified as adapters. Organisation-owned collections remain with each organisation's separately approved merchant setup.
- **P03:** checkout remains disabled while `MONEY_DISABLED=true`. The page previews only the verified-quote → available method → server/provider-confirmed result/receipt sequence. No synthetic pending/success/failure/receipt states remain. Recurring consent is called out as a separate contract.

No source changes were made to backend, global shell, shared themes, NG52 organisation Admin, gateway adapters or financial operations. No request, charge, payment status or paid entitlement is simulated.

## Browser and accessibility spot checks

- 40 before and 40 after captures; zero document/body/page horizontal overflow in the recorded matrix.
- After-render browser page errors: zero.
- These captures verify component presentation and responsive layout only. They do not prove that the components are mounted in the current integrated Customer runtime.
- Keyboard: first Tab reaches the named Back button with a visible 3px focus outline inside the viewport. All interactive controls in the reviewed screens had an accessible name in the synthetic render.
- Text wrapping was checked in mobile and desktop captures. Sampled text contrast ratios for the corrected content range from 4.91:1 (Light) to 5.94:1 (Dark) at the minimum sampled combinations; all sampled combinations exceed WCAG AA normal-text 4.5:1. This is a targeted contrast sample, not a full application accessibility audit.
- Focused tests: 22 passed, 0 failed. Customer production build succeeded (Vite emitted its existing large-chunk advisory).

## Remaining gates

- Real catalog/subscription APIs and authenticated account/session behavior require Antigravity's integrated runtime verification.
- No checkout, customer payment method selection, recurring consent, cancellation, renewal, receipt, entitlement or Boost delivery API was exercised or added.
- Founder visual review remains pending. Do not merge or deploy from this branch.

Full capture lists and overflow metrics are in [`before/browser-metrics.json`](before/browser-metrics.json) and [`after/browser-metrics.json`](after/browser-metrics.json).
