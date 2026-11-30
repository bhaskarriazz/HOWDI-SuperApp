# HOWDI Spark Studio / Shop / media — C29 isolated handoff

Date: 30 Nov 2026 IST
Base: PR #172 @ 5300cf75a7a7633fc4606bdbc1039577d7806668
Handoff branch: chatgpt/spark-publish-handoff-c29-20261130
Status: source-inspected compatibility adapters + focused test definitions; **not integrated into the running app, not executed in CI, not merged, not deployed.**

## Authority and actual source
- Backend uses CommonJS server.js, pg, and existing HTTP handlers. There is no prisma/schema.prisma at this C29 SHA; proposed Express/Prisma examples from the user are reference proposals, NOT directly compatible production implementation.
- Existing Spark backend: backend/spark-gateway.cjs, authenticated /api/v8/spark/*. Existing Spark UI: apps/customer/src/v8/zen/spark/{SparkAurora.jsx,SparkScreens.jsx,sparkChat.mjs,SparkImageQuestion.jsx}; Gemini is opt-in and image-question capability is not product-background generation.
- Existing Shop inventory and media: backend /api/vendor/products and /api/vendor/product-media; apps/customer/src/v8/zen/roles/ZenBizA.jsx BZ04 is the real Vendor Product Studio, with approved vendor gate and server owned product identity. apps/customer/src/v8/shop/VendorStore.jsx is a second existing vendor surface. Reuse validation and stock/variant readback.
- News and intelligence review work: branch cw2/spark-global-intelligence-20261126 has SparkNews.jsx, SparkKnowledge.jsx, SparkWeatherKisan.jsx, SparkUtilities.jsx, sparkNewsLogic.mjs, screenshot fixtures and tests. It diverged from C29; selective file carry required. SP07–SP10 SparkAurora shortcuts by themselves do not prove mounted screens. News reuses Connect visibility-filtered trendingArticles and authenticated SmartView search with source links and sanitization.
- Music: C29 has the reviewed rights-gated StoryMusic.jsx, music/player.mjs and shared/music/catalogue.mjs. Older cw2/mandi-news-music-20261112 branch contains separate FreeMusic.jsx, voice.mjs, backend/music.cjs and public-info/news.cjs; those specific files are absent in C29 and the branch diverged, so do not blind cherry-pick. Preserve rights clearance by usage (playback vs Story vs redistribution) and no arbitrary third-party music streams.
- Training videos: existing Learn LessonPlayer.jsx supports real course media and official link-out, and Connect owns existing Vibe/video experiences. Neither equals a regional trending-videos service.
- Public trending video provider: branch cw2/spark-global-intelligence-20261126 document ENG-VIDEO-01-provider-gate.md says BLOCKED pending official provider API/embed, rights, locale and quota contracts. Keep unavailable, not mocked as live. SmartView Read Original Aloud is already implemented and should not be duplicated.
- HOTS/teacher/school: existing Learn lesson/teacher flows remain authoritative; School worksheet/course publishing needs teacher review and approved backend contract; School Notices SC04 remains on visual HOLD.

## Why reference code cannot be pasted
Proposed routes from the two user-supplied bundles use a new Prisma schema and independent Express routes; the current backend is not organized that way. They include fallback pseudo-authenticated preview identities, user-supplied image URLs, client blob URLs sent to servers, client-supplied tenant/seller IDs, naive regex moderation, unreserved generation quota, arbitrary product inserts, an AI 'studioImageUrl' which sometimes contains only an empty backdrop, product stock defaults that silently change zero, unconfirmed batch publishing and raw backend exception messages. The optional WebRTC filter sample does not actually use the person segmentation mask in the composite. None is a release-ready bridge.

## Prepared isolated artifacts
1. apps/customer/src/v8/zen/spark/sparkShopDraft.mjs: pure Spark-to-BZ04 draft normalization, strict rupees/paise and 0 stock handling, max 10 batch drafts, confirmed existing vendor-media receipt requirement, and optional EN/TE/HI text drafts. It does NOT authenticate, upload, persist or publish.
2. apps/customer/src/v8/zen/spark/sparkContentHandoffs.mjs: capability-gated owner routes for Connect licensed music and Vibes, Learn course navigation, Spark News/Knowledge, Spark AI and BZ04 vendor draft. Unmounted providers remain unavailable.
3. apps/customer/tests/spark-publish-contract.test.mjs: 10 Node test definitions. These tests **have not been executed** in this connector session; CW2 must run them and provide actual receipts.

## CW2: frontend integration, isolated from existing active P0 assignment
- Compare these files to C29 SHA and current CW2 branches; do not disturb protected shell, PR #158 or #172. Keep six-pillar dock Connect, Shop, Spark, Move, Work, Learn and Home via logo.
- Add an approved-vendor entry to Spark Studio and/or BZ04. Source vendor approval from live server and existing VendorGate, never a UI-provided flag. The new studio may create editable canvas/photo/translation DRAFTS, but cannot auto-insert products.
- For Shop, only route verified Spark drafts to existing BZ04 (params.sparkDraft), where seller inspects title, bilingual copy, category, confirmed images, price, stock, variant settings and explicitly chooses save/publish. BZ04 alone uses the existing authenticated POST/PUT /api/vendor/products contract after server-side entitlement check. Distinguish save design draft vs publish Shop catalog item.
- For images, require upload through existing /api/vendor/product-media and confirmation of the returned media receipt/ownership. Never POST arbitrary blob or fake AI image URLs into inventory. Actual cutout/compositing/inpaint is disabled until approved provider, R2 verification, consent/minor and quota contracts work.
- Bulk 1–10 images is a review-only draft queue until Codex implements and proves idempotent, atomic server batch creation with validation, duplicate prevention, stock/variant integrity and audit. No automatic 10-product POST loop and no success toast without genuine server receipts.
- Compare/port only approved News/Learn/Knowledge/Kisan/Utilities pieces from cw2/spark-global-intelligence-20261126; mount SP07–SP10 and add truthful provider states, source attribution and safe SmartView routing. No synthetic news articles or fabricated date.
- Reuse C29 licensed music, retain Connect ownership, and only selectively port older FreeMusic or voice features after checking rights, UI and existing authorization. Don't bypass catalogue usage licence for product promotion. Spark may route music intent to existing player; no uncontrolled autoplay.
- Direct lesson/training video to existing Learn, community video to Connect; leave regional trending-videos unavailable until official embeddable provider and rights/age/locality review. Do not call lesson videos regional trending.
- HOTS worksheets are editable teacher drafts only unless a separate approved lesson/School publish contract exists. The source's 'publish to School' button must not silently write live curriculum. Call filters are optional future work, OFF by default, not release blocking.
- Run focused tests, current Customer build, and responsive 390/768/1280/1440 light/dark screenshots. Clearly label synthetic fixtures vs actual signed-in acceptance. Return exact changed-file manifests and local commit; no merge or deploy.

## Codex Main: backend/security separate handoff
- Map any new Spark design persistence to existing PostgreSQL and role/session/tenant fences; no Prisma or unapproved migrations. Existing vendor POST/PUT endpoints are authoritative. Never trust seller/tenant from client payload.
- Any new bulk commit needs atomic transaction, idempotency/replay handling, uploaded media ownership checks, proper product restrictions, rate/cost control, error redaction and no duplicate creation on unknown outcome. Avoid broader C29 source mutations until current P0 response is stabilized.
- Verify official generation models, R2 upload/signed link storage, paid AI cost controls, minor privacy, provider availability and true product cutout composite before enabling buttons.
- Current live beta email token storage and Admin service unavailability remain P0. No Studio changes to live hosts, no payment action, no 0036/0045 migrations.

## Publication gates
- Node contract tests, build, UI fixture/browser tests, real vendor HTTP+PG acceptance (ownership/foreign vendor deny/zero stock/variants/duplicate request), truthful news/music/video/lesson source behavior, visual approval, P0 incident closure, exact SHA CI and separate Founder permission to merge/deploy.
- Current status: C29 PR #172 draft; no published Spark changes to beta.howdi.in or admin.howdi.in. This handoff branch does not grant authority for source merge, database DDL, Cloudflare changes or hosting.
