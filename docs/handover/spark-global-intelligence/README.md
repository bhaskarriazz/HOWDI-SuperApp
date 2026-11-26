# CW2 Spark Global Intelligence — News, Learn, Kisan and Utilities

**Branch:** `cw2/spark-global-intelligence-20261126`
**Base:** `e578440254cffb0eb03c04d752b1d3310957f179`
**Scope:** Spark internal News discovery plus source-backed Learn, Weather/Kisan context, and device-local utilities. This is an isolated review branch, not integration or release approval.

## Implemented

- Added `SP07` to Spark's internal screen registry and linked it from Spark Discover.
- Added a source-backed HOWDI community article section using Connect Home K5A's visibility-filtered `trendingArticles` response. Public keys and article paths are checked before navigation; cover URLs are allow-listed again on the client.
- Added World, India, Telangana and typed Local query choices using the existing authenticated SmartView search client. A search happens only after a signed-in user selects **Find coverage**. Guest actions route to sign-in and do not call the search endpoint.
- Search results show their source domain, provider attribution, the missing publication timestamp honestly, and an **Open safely** action to the existing SmartView `SV02` URL checks. The screen shows only returned excerpts and links; it does not republish external articles.
- Added a shared Spark-internal section strip. The established HOWDI dock, global shell tokens, six-pillar order and HOWDI-logo Home behavior are untouched. Learn routes to existing SmartView and HOWDI Learn. Utilities routes to local QR and the existing Kisan profile screen. Videos and Music remain gated; Music remains on its separate branch.
- Reused the existing SmartView Reader and Read Original Aloud (`SV03`/`SV05`); no second reader or TTS implementation was added.
- Added `SP08` Learn/Knowledge as a source-backed bridge to existing SmartView `SV01` and HOWDI Learn `L01`. Wikipedia/Wikimedia, OpenAlex and World Bank remain unavailable; no sample research results are shown.
- Added `SP09` Weather & Kisan using the existing owner-scoped `GET /api/kisan/profile` hook for the signed-in user's saved area/language. Forecast and mandi data are unavailable; no GPS, estimates or sample prices are used.
- Added `SP10` Everyday Utilities with the installed QR encoder. Text/URLs are encoded locally in screen memory and can be downloaded as PNG; no API, persistent storage or HPay transaction is involved.

## Verification

- Logic tests: **4 passed, 0 failed** (`apps/customer/tests/spark-news-logic.test.mjs`).
- Mounted ZenHost browser fixture: **20 passed, 0 failed**, covering News 390×844, 768×1024, 1280×800 and 1440×900 in Light and Dark; Learn, Kisan and Utilities captures at the same four sizes/themes; safe SmartView routing; Kisan error/retry, guest/account privacy; and QR generation, download target, clear and navigation clearing.
- Responsive overflow assertions: **0 failures**. Fixture browser errors: **0**. API mutations: **0**. The News capture intercepted two `news.example.test` iframe requests after explicit user selection; neither reached a real publisher.
- Customer Vite production build: **passed**. Existing bundle-size warning remains (>500 kB chunks).
- Browser data and session are synthetic fixtures, visibly labelled in screenshots. No authenticated HOWDI backend, actual Brave request, hosted runtime, provider billing, or Founder acceptance was tested.

See [screenshots](screenshot-gallery.md), [API/provider status](api-provider-status.md), [integration contract](integration-contract.md), individual [batch receipts](batches/), and test/build receipts in `evidence/`.

The requested Founder-review views are available directly: 390 × 844 Light News and 1440 × 900 Dark SmartView after an explicit source-open interaction. Both are source-rendered from the mounted React fixture; the account/content and publisher iframe remain synthetic and intercepted. See `screenshot-gallery.md` and `evidence/smartview-capture-results.json`.

## Remaining Spark Global work

Trending Videos is **blocked** until an official provider/embed contract, rights, quotas, attribution, caching and safety requirements are approved. Structured research services, live weather, mandi/crop data, plant ID, transit, food, PIN lookup, holidays, books and Spark voice remain unavailable pending provider contracts and policy review. Music remains on its independent rejected-for-visual-review branch. This package does not claim authenticated backend acceptance, rights approval, Founder approval, release readiness, merge or deployment.
