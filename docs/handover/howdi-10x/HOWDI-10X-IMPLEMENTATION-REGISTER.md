# HOWDI 10X implementation register — first batch

Frontend repair commit: f42904f8f854ac031c16bfb53e7292eee7a24fa2. Base: e578440254cffb0eb03c04d752b1d3310957f179.

| ID | Source | Change |
| --- | --- | --- |
| 10X-C01 | apps/customer/src/v8/connect/PostActions.jsx | Uses existing modal focus behavior and keeps the original opener across sheet transitions. Removes unverified reach/duration figures from the fallback paid Boost preview. |
| 10X-S01 | apps/customer/src/v8/zen/shop/ShopBrowse.jsx | Resolves variants within the selected colour, gates unresolved variant actions, and validates the exact selected variant with the existing cart API. |
| 10X-M01 | apps/customer/src/v8/zen/move/RiderScreens.jsx | The Ride control focuses the existing destination textbox. Existing route and booking gates are preserved. |
| 10X-W01 | apps/customer/src/v8/zen/work/ZenWorkBook.jsx | An unavailable explicitly targeted worker requires a deliberate replacement choice. Broad discovery keeps its existing initial selection. |

Focused test sources: apps/customer/tests/10x-child.browser.cjs, apps/customer/tests/10x-root-journey.browser.cjs, apps/customer/tests/browser/10x-child/index.html, and apps/customer/tests/browser/10x-child/main.jsx. Child fixture: 16/16 after groups across eight widths and two themes, covering four journeys per group. Six paired baseline groups for Connect, Shop and Move and one Work baseline capture. Customer production build passed with the existing chunk-size advisory. Root smoke outcomes are observations and include unresolved checks.

Existing flows verified separately: six synthetic fixture groups covered Spark Voice preview → Keyboard and the established Learn course → server-selected lesson route, at 390/768/1440 in both themes. No Spark or Learn production source changed.

The production-preview root smoke rendered all six pillar entry markers in Light and Dark at 390, 768 and 1440px. The logo selected /home in all six runs. The browser was seeded as a returning guest and network fixtures returned 503 for app API calls. This establishes entrance navigation only. The separate fresh-storage probe exposed the legacy WelcomeIntro overlay.
