# Spark PR #138 source reconciliation evidence

## Source

The current release candidate advanced from `4826324d51c31da13a381adad56203ac9314c712` to `81ae65df81b1199677ffcf8951cfc44d799fa555`. The Spark changes in `81ae65d` overlap PR #138 in `SparkMascot.jsx`, `SparkScreens.jsx`, and `spark-mascot.css`.

Reconciliation preserves the release candidate's `SparkMascot.jsx`, `spark-mascot.css`, `SP03` voice screen, and candidate commits. The approved responsive SP01 workspace and CW2 SP02 improvements are retained. The small Snowman component and styles were moved to `SparkCompactSnowman.jsx` and `spark-compact-snowman.css` so the responsive assistant does not replace the newer candidate mascot. `SparkScreens.jsx` retains the candidate SP03 implementation alongside the CW2 SP02 assistant/chat integration.

No global navigation, Home, Connect, Shop, Move, Work, Learn, backend, schema, or provider configuration was changed by CW2 in this reconciliation.

## Verification

- Customer Vite production build passed, 464 modules transformed. Vite reports its existing large-chunk advisory.
- Focused Spark, provider, boundary, lifecycle, canonical dock, HPay-gate, and chat unit tests: **39 passed, 0 failed**.
- Mounted responsive browser suite: **17 passed, 0 failed**, across 360, 390, 768, 1280, and 1440 px in Light and Dark modes. No page errors, console errors, or owner writes in the final run.
- The 8 main 390/768/1280/1440 screenshots are pixel-identical to the prior mounted Spark screenshots at the same sizes and themes. Eight viewport screenshots (390, 768, 1280, and 1440 px in both themes) plus interaction-state captures are included here. The browser layout matrix also passed at 360 px.
- Local root route smoke with synthetic storage verified the current visible dock and Spark route to SP01. It is not authenticated backend acceptance.

## Known test harness issue

The unchanged legacy `zen-spark-sp02.browser.mjs` uses the hidden old dock selector `.howdi-dock-v2` and the old SP01 label “Ask anything.” The current shell exposes the visible dock as `.fhv-dock`, and the composer is labelled “Ask Spark or search HOWDI.” See `legacy-sp02-harness.txt`. CW2 did not modify the shared shell or that test harness.

## Acceptance limits

Speech recognition state and gateway API responses were exercised with synthetic browser fixtures. Real microphone permissions, authenticated Spark gateway behavior, live News/Weather/Kisan providers, and destination-module authenticated behavior remain separately unverified. The release candidate's existing SP03 sample-mode implementation remains intact.

## Files

- Viewport screenshots: `spark-{360,390,768,1280,1440}-{light,dark}.png`
- Interaction captures: `fixture-*.png`, `mounted-listening-390-dark.png`, `root-spark-390-dark.png`
- Browser evidence: `browser-results.json`, `responsive-browser.log`
- Build/test receipts: `build.log`, `focused-tests.log`
