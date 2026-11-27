# Spark visual correction for PR #138

This review follows the Founder’s 27 November 2026 correction. The reference ZIP matched SHA-256 `d106ec895a328c547725df6ec34b683fb7e0d8d7d161cd39b0ca36338e66f849` and all five internal checksums. The release candidate remains the base at `4826324d51c31da13a381adad56203ac9314c712`. [Founder correction](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/138#issuecomment-7216227030) · [Approved reference package](https://drive.google.com/file/d/1a6VmxJVEUSynG3JAiL6Y0ejxbqb0_7Sv/view)

## Mounted Customer captures and board comparisons

The full React viewports show the existing HOWDI shell with local Spark content. Each comparison crops the approved board to the Spark content and pairs it with the matching React viewport. Screenshots use an intercepted API and a synthetic account.

| Viewport | Light capture | Dark capture | Light comparison | Dark comparison |
| --- | --- | --- | --- | --- |
| 390 × 844 | [React](spark-390-light.png) | [React](spark-390-dark.png) | [Board vs React](comparison-390-light.png) | [Board vs React](comparison-390-dark.png) |
| 768 × 1024 | [React](spark-768-light.png) | [React](spark-768-dark.png) | [Board vs React](comparison-768-light.png) | [Board vs React](comparison-768-dark.png) |
| 1280 × 800 | [React](spark-1280-light.png) | [React](spark-1280-dark.png) | [Board vs React](comparison-1280-light.png) | [Board vs React](comparison-1280-dark.png) |
| 1440 × 900 | [React](spark-1440-light.png) | [React](spark-1440-dark.png) | [Board vs React](comparison-1440-light.png) | [Board vs React](comparison-1440-dark.png) |

[Mounted phone listening state](mounted-listening-390-dark.png) uses synthetic browser speech events. It shows the ear arcs, listening state, transcript and Stop in the same Spark workspace. The eight main captures use the production Customer build with a synthetic account and intercepted APIs. Phone captures show Ready. Tablet, laptop and desktop show Spark’s actual local clarification for “Hey, I want a plaza.”

## Composition and differences

- **Phone** centers the small snowman and its state above one voice and text composer. Six shortcuts form a compact grid above the existing dock. The controls use one mic button beside the input.
- **Tablet** places conversation and tasks on the left, with the assistant and its composer on the right in both themes. This follows the Dark board’s pane order and applies the requested split to the Light view as well.
- **Laptop and desktop** fill the usable width beside the curved rail with the assistant at left, conversation and actions at right, and a shared composer below. The old centered max-width stack and its separate status and title rows are gone.
- **Live data and shell** are subject to existing contracts. The board’s example venue cards become a real clarification and actionable shortcuts. The shared 768 px dock still has its baseline frame and the same outer icon positions, and the global account label still clips at that width. These baseline shell differences are visible in the captures. The Spark shortcuts clear the dock.

The exact layout comparisons describe each board crop. News, Learn and research, Weather and Kisan, Utilities, SmartView, the voice conversation preview, Snap, Sample plan and privacy remain available through Spark tools. Confirmed handoffs use the original owner routes and existing authorization.

## Verification

At 1280 and 1440 the workspace starts 24 px below the shared header and uses about 94% of the space beside the rail. Phone shortcut clearance at rest is 162 px at 360 and 206 px at 390 in both themes. After a long prompt, the last shortcut scrolls 27 px clear of the dock. The lowest measured shortcut label contrast is 7.4:1.

- [Focused tests](focused.log) passed 32 of 32.
- [Browser checks](browser.log) passed 17 of 17, with zero page errors or console errors. The [measured layout evidence](browser-results.json) includes device order, width use, contrast, dock clearance, scroll access, listening, provider and permission fallbacks, session isolation, secondary routes and draft keyboard focus.
- [Chat browser regression](chat-browser-regression.log) passed at four widths using intercepted gateway responses.
- [Customer build](build.log) passed with the existing Vite chunk size warning.
- The full Customer suite’s 14 preexisting failures matched the pinned base in the previous run. The correction reran the focused Spark tests and browser checks. [Prior full-suite baseline receipt](../cw2-spark-mascot-20261127/full-suite-baseline.txt)
- [SHA-256 manifest](SHA256SUMS) and [source file list](source-files.txt).

Physical microphone and speech provider behavior, authenticated chat and live place, weather and mandi results remain separate acceptance items.
