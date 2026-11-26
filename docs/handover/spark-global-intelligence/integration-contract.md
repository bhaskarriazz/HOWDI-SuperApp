# Antigravity integration contract

## Component entry

- `ZenSpark.jsx` registers `SP07` in the existing Spark `ZenModule` screen map.
- `SparkAurora.jsx` renders the internal `SparkSectionNav` with Discover selected.
- `SparkNews.jsx` exports `SP07` and `SparkSectionNav`. The module receives the existing ZenKit screen props: `{ ctx, go, back }`.
- The News page uses `ctx.api(path, { signal })`, `ctx.openRoute(route, articleDto)` for K5A article details, `ctx.requireLogin()` for guest external search, and `go("SV02", { url })` for the existing SmartView viewer.
- `SP08` is the Spark Learn/Knowledge bridge. It delegates to existing `go("SV01")` for SmartView and `ctx.openZen("learn", "L01")` (falling back to `ctx.openArea("learn")`) for HOWDI Learn. No structured research provider is enabled.
- `SP09` is the Weather & Kisan utility screen. It uses `useKisanProfile(ctx)` (existing GET `/api/kisan/profile`) for the current account's saved area/language, and routes profile management to existing `roles/K01`. It adds no profile editor, backend route or location permission.
- No new backend endpoint, application session prop, router adapter or main-shell dependency is added.

## Navigation lock

This patch does not contain or modify the global dock, logo, global header, shell CSS, shared design tokens, or main navigation files. Spark's sub-navigation is within the Spark screen only. Canonical dock order remains Connect · Shop · Spark · Move · Work · Learn; Spark remains the center item; Home remains accessible from the HOWDI logo.

The internal tabs route Discover to `SP01`, News to `SP07`, and Learn to `SP08`. Learn links only to existing SmartView and HOWDI Learn routes; Wikipedia/Wikimedia/OpenAlex/World Bank remain unavailable. Videos and Music remain disabled; Utilities is the next implementation batch. Music is isolated on `cw2/spark-music-v1-20261126` at `9e6dca5be2896f905d3a83db48cc8ecc260cd627`; do not copy its source into this branch or replace a later Antigravity base while reconciling.

## Integration checks

1. Reconcile the two isolated Spark branches file-by-file. `SparkAurora.jsx` and `ZenSpark.jsx` may need coordinated edits when Music is registered; do not resolve this by taking one branch's whole file over the other.
2. Mount Spark in the approved HOWDI shell and verify the actual six-item dock still renders unchanged on phone, tablet and desktop.
3. Verify real `ctx.api` authentication for Connect Home and SmartView against the approved test backend; confirm a guest receives only public Connect articles and cannot call SmartView search.
4. Confirm `openRoute` opens the correct article in the application and honors current session/permission behavior.
5. Verify external provider terms, billing/quota and cache/retention policy before enabling live SmartView search on Beta. The UI does not configure provider credentials.
6. Do not mark News authenticated, rights-approved, Founder-accepted or release-ready based on this fixture.
