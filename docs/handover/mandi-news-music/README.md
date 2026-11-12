# CW2 Mandi + News + Free Music implementation handoff

Founder confirmed this single branch and its three modules. Initial281e804 baseline was valid; Main's5d02f68 SmartView integration was reconciled without losing Music work. Historical `cw2/connect-story-music-empty-state`6f79c0441864c128603cb54dd70477436fb7faa2 was inspected: its approved prompts/field/picker were label-only. The new package reuses that composition and shared controls, without overwriting the historical branch or active protected source.

## Source and integration

- Mandi: K02 alone delegates provider observations to the new publicInfo panel. Existing Kisan profile, machinery/lesson previews and produce-listing preview are preserved. Sample price figures are removed from the active K02 view. Its private preview inputs/filter state reset at account boundaries. Source crop suggestions are supplemented by exact typed names, because the live catalogue endpoint omitted valid crops.
- News: new NEWS01 inside the existing Spark router; search/language/time window, headline links, source/seen time, loading/empty/error/retry. No scraped articles, images, fake live headlines, or NewsAPI developer-plan workaround.
- Music: reviewed three-track provider, artist/collection/genre search and album unavailable state, native play/pause/seek/volume/queue, licence attribution, optional MediaSession/background policy, offline/errors/retry, server-backed account library API/client and clearable recent history. No token duplication or browser-wide saved-song key. Unknown/hydrating never becomes guest.
- Story: actual reviewed suggestions replace mood-label mocks in the proposed active prompt/field path. The existing composition is reused with 44px controls and guarded callbacks. Picker previews1–30second excerpts. Canonical refs fit the existing VARCHAR120 field; no new Story column/recording upload is required. Legacy labels remain non-playable. Desktop chip opens the existing focused sheet; mobile full-view binding uses the actual player. Closing/unmounting stops it. Credits identify the excerpt and synchronization.

## Owner patches — only this combined set

These exact patches remain UNAPPLIED to protected working files:

1. `protected-backend.patch`: Main's `backend/server.js`. Registers one persistent public-info service (shared cache/quotas), request-local Music library/catalogue adapter, and Story reference validation. No runtime DDL or provider credentials.
2. `protected-spark.patch`: `apps/customer/src/v8/zen/spark/ZenSpark.jsx`. Adds MU01, MU_STORY_PICK, MU_STORY_PLAY, MU_STORY_FIELD and NEWS01 to the existing Spark screen registry. Aurora and the six-item dock remain unchanged.
3. `protected-connect.patch`: App.jsx, HowdiStoryMusic.jsx and HowdiStoriesV8.jsx. Uses actual existing ZenHost props for scoped field/picker/viewer, keyed Story refs on Story change, reviewed suggestions and canonical serializer. No invented authentication context. No ZenHost/identity-region modification.
4. `mandi-k01-label.patch`: owner-applied K01 card copy links to dated source observations instead of sample-price claims; K01 profile implementation unchanged.

Main applies these after integrating this source and checking its current preimages. **Do not also apply the obsolete standalone Music patches from the first local commit.** They were replaced by this combined set to avoid duplicate/conflicting registration. `backend/tests/music-owner-patches.cjs` applies only these four patches in temporary copies for actual component/build verification; it does not edit protected source.

Deep links after registration: `#zenmod=roles&zen=K02`, `#zenmod=spark&zen=NEWS01`, `#zenmod=spark&zen=MU01`. No seventh dock item or main pillar.

## Spark command contract

`parseMusicCommand` / `executeMusicCommand` in `voice.mjs` handle “Hey Howdi, play songs”, requested titles, pause/resume, next/previous, artist/language search and opening Music. Actual registered host/controller/native audio checks cover command execution. A Music screen accepts `registerMusicCommands(handler)` in its owner-supplied entry params and unregisters on unmount; retained handlers fail at the original host boundary. No untrusted global window command listener.

The active Aurora/recognition owner connects its approved transcript/action dispatcher to that handler. If no player is mounted, open MU01 with query/artist/language filters; report `opening`, not `playing`. Browsers may require a Play gesture. Real wake-word recognition/microphone/provider integration is **not claimed** by these contracts. Aurora source is untouched.

## Database and runtime dependencies

Only Music's private library needs a new table: `docs/handover/free-music/music-library.UNNUMBERED.sql`. Main owns canonical numbering/bootstrap, identified runtime grants and any PostgreSQL acceptance. No SQL from this package was executed. No0036, schema bootstrap, new role/grant or production database operation. API statements bind the server-authenticated user; version checks prevent stale overwrites, with honest409 refresh and503 missing-schema responses. Ambiguous dispatched write failures require readback before another save; the client queue is bounded and saving controls do not claim optimistic success. Private library fixture tests are not PostgreSQL/RLS/authenticated backend acceptance.

Mandi/News are read-only and need no database, secrets or paid service. Upstreams receive only fixed-origin public queries/Accept; HOWDI auth headers/cookies are not forwarded. Main must reconcile rate budgets if deploying multiple replicas on a shared IP. See PROVIDERS.md for licences, quotas, known stale coverage and the GDELT availability blocker.

## Reproduce focused checks

```sh
npm ci --ignore-scripts
node --test apps/customer/tests/music/rights-player.test.mjs apps/customer/tests/music/library.test.mjs backend/tests/music.test.cjs backend/tests/public-info/providers.test.cjs
# Test-only actual read-only route + real providers; loopback, no PostgreSQL:
NODE_USE_ENV_PROXY=1 node backend/tests/public-info/serve-local.cjs
./node_modules/.bin/vite --config apps/customer/tests/music/vite.config.mjs
# Run the focused *.test.mjs browser runners and public-info/live.browser.mjs
# with PLAYWRIGHT_MODULE pointing at an installed Playwright package.
npm run build --workspace apps/customer
./node_modules/.bin/vite build --config apps/customer/tests/music/build.config.mjs
```

The clean Customer build preserves shared source; its protected Music/News registration is pending. The separately labelled integration-preview build transforms the exact owner patches in memory and includes the new reachable screens. Main must apply the patches and rebuild at a canonical SHA before deployment. Neither archive is an acceptance/deployment authorization.

Evidence records real native MP3 decoding/time progression and isolated real public-info HTTP/provider calls separately from fixture-auth/library/UI tests. Original failures (native media reload, layout overlap, incomplete source crop list and test selectors) are retained transparently. Unrelated closed Q-005/Move/Spark/Shop/Learn suites were not rerun.

SOURCE IMPLEMENTED: owned modules and precise integration patches. TESTED: focused local results. INDEPENDENTLY VERIFIED / INTEGRATION ACCEPTED / HOSTED / DEPLOYED: not claimed. MONEY_DISABLED=true, migration0036 HOLD, private-beta restrictions and all existing release gates remain.
