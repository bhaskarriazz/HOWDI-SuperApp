# Product Studio React Responsive Evidence Report
Date: 2026-10-31T02:55:09.795Z
Tested Components: apps/customer/src/v8/studio/StudioProjectWorkspace.jsx, StudioStorefrontPreview.jsx
Tested CSS: apps/customer/src/v8/studio/studio.css + Theme CSS (Actual Application CSS)

## Bounding-Box Deviation Across Viewport Widths
| Width | Canvas Size | Target Coordinate | Pin Marker Center | Deviation (ΔX, ΔY) | Total Deviation | Result |
|---|---|---|---|---|---|---|
| 390px | 324x320 | (179.0, 820.5) | (178.9, 820.4) | 0.11px, 0.11px | 0.15px | **PASS (Sub-pixel centered)** |
| 768px | 702x320 | (349.0, 633.8) | (349.0, 633.6) | 0.00px, 0.11px | 0.11px | **PASS (Sub-pixel centered)** |
| 1280px | 790x320 | (389.0, 607.8) | (388.6, 607.6) | 0.41px, 0.11px | 0.42px | **PASS (Sub-pixel centered)** |
| 1440px | 897x320 | (436.0, 607.8) | (436.6, 607.6) | 0.59px, 0.11px | 0.60px | **PASS (Sub-pixel centered)** |

## Verified Criteria:
- [x] Sub-pixel centering accuracy (Δ < 1.0px) across 390, 768, 1280, 1440px
- [x] Relative percentage preservation after dynamic resize
- [x] Visible keyboard focus indicators on canvas region, pin buttons, and feedback controls
- [x] Cart drawer focus trap, initial focus, Escape dismissal, and focus restoration
- [x] Actual application CSS verified in DOM (not simplified substitute)
