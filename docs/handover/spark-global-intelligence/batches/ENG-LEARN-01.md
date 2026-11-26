# ENG-LEARN-01 — Spark Learn/Knowledge bridge

**Status: Implemented as a source-backed navigation bridge; structured academic discovery remains unavailable.**

- Added Spark internal `SP08` and enabled the existing internal Learn section entry. The approved global six-pillar dock and all shell/navigation files remain untouched.
- `Open SmartView search` routes to existing `SV01`. Provider availability and signed-in behavior remain owned by SmartView; this slice adds no API client or search result data.
- `Open HOWDI Learn` delegates to the existing `ctx.openZen("learn", "L01")` route when present, with `ctx.openArea("learn")` fallback.
- Wikipedia/Wikimedia, OpenAlex and World Bank are explicitly shown as not connected. No research results are fabricated.
- CSS is scoped to the SP08 screen. The test fixture uses a synthetic session and visible fixture marker.

## Evidence

The focused browser scenario routes to Learn L01 and SmartView SV01 with **1 pass, 0 failures, 0 page errors, 0 API mutations**. Screenshots are `evidence/spark-learn-390-light-synthetic-fixture.png` and `evidence/spark-learn-1440-dark-synthetic-fixture.png`. This is component/navigation evidence, not authenticated backend acceptance or Founder visual approval.

## Remaining dependency

Each structured provider requires an accepted API contract, commercial and attribution terms, caching/retention policy, quota/security review, and provider-backed tests before it can be enabled.
