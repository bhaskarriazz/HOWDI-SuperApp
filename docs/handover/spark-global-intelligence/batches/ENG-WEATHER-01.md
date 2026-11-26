# ENG-WEATHER-01 — Weather & Kisan profile context

**Status: Profile context implemented; weather and market data remain unavailable.**

- Added isolated Spark screen `SP09`, reached through the Utilities section.
- Reuses `useKisanProfile(ctx)` and its existing `GET /api/kisan/profile` contract. It displays only the current account's saved `location_text` and `language_code`.
- The existing hook aborts reads and fences responses across account/session changes. Guest state does not call the profile endpoint; the UI removes private profile values on logout/switch.
- `Manage profile` delegates to the existing Kisan role screen (`roles/K01`) and does not create a second editor or write API.
- Weather forecasts and AGMARKNET/mandi data are explicitly unavailable. The screen does not request GPS, infer crops, or show sample prices.
- The source-rendered browser fixture returns synthetic profile values; this does not prove authenticated PostgreSQL permission behavior.

## Evidence

Focused mounted browser scenarios cover profile read, account A→B clearing, provider-unavailable status/error retry and guest privacy. Screenshots: `evidence/spark-kisan-390-light-synthetic-fixture.png` and `evidence/spark-kisan-1440-dark-synthetic-fixture.png`.

## Remaining dependencies

Authenticated backend verification must prove that Kisan profile reads require the active account and Kisan permission. Weather and mandi features require approved provider contracts, terms, attribution, quota/caching policy and real integration before results are displayed.
