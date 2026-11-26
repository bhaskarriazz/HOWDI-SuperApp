# CW2 Spark Global Intelligence — News slice

**Branch:** `cw2/spark-global-intelligence-20261126`
**Base:** `e578440254cffb0eb03c04d752b1d3310957f179`
**Scope:** Spark internal News discovery only. This is a review branch, not integration or release approval.

## Implemented

- Added `SP07` to Spark's internal screen registry and linked it from Spark Discover.
- Added a source-backed HOWDI community article section using Connect Home K5A's visibility-filtered `trendingArticles` response. Public keys and article paths are checked before navigation; cover URLs are allow-listed again on the client.
- Added World, India, Telangana and typed Local query choices using the existing authenticated SmartView search client. A search happens only after a signed-in user selects **Find coverage**. Guest actions route to sign-in and do not call the search endpoint.
- Search results show their source domain, provider attribution, the missing publication timestamp honestly, and an **Open safely** action to the existing SmartView `SV02` URL checks. The screen shows only returned excerpts and links; it does not republish external articles.
- Added a shared Spark-internal section strip. The established HOWDI dock, global shell tokens, six-pillar order and HOWDI-logo Home behavior are untouched. Videos, Music, Learn and Utilities remain disabled until their approved provider or module integrations are ready; Music remains on its separate branch.
- Reused the existing SmartView Reader and Read Original Aloud (`SV03`/`SV05`); no second reader or TTS implementation was added.

## Verification

- Logic tests: **4 passed, 0 failed** (`apps/customer/tests/spark-news-logic.test.mjs`).
- Mounted ZenHost browser fixture: **13 passed, 0 failed**, covering 390×844, 768×1024, 1280×800 and 1440×900 in Light and Dark; region searches, safe SmartView navigation, typed Local search, guest sign-in, error/retry, account-switch result clearing and no horizontal overflow.
- Fixture browser errors: **0**. API mutations: **0**. External requests: one intercepted `news.example.test` iframe request after the explicit SmartView open action.
- Customer Vite production build: **passed**. Existing bundle-size warning remains (>500 kB chunks).
- Browser data and session are synthetic fixtures, visibly labelled in screenshots. No authenticated HOWDI backend, actual Brave request, hosted runtime, provider billing, or Founder acceptance was tested.

See [screenshots](screenshot-gallery.md), [API/provider status](api-provider-status.md), [integration contract](integration-contract.md), and test/build receipts in `evidence/`.

The requested Founder-review views are available directly: 390 × 844 Light News and 1440 × 900 Dark SmartView after an explicit source-open interaction. Both are source-rendered from the mounted React fixture; the account/content and publisher iframe remain synthetic and intercepted. See `screenshot-gallery.md` and `evidence/smartview-capture-results.json`.

## Remaining Spark Global work

This commit is not the full Spark program. Official Videos provider/API and licensing, structured knowledge/academic sources, Weather and Kisan provider contracts, general utility integrations, and Voice availability remain unimplemented or gated. Current provider commercial terms, caching, quota, attribution and billing approval must be verified before a live provider is enabled. No keys, migrations, protected merges, dock changes, paid-provider configuration, or deployment are included.
