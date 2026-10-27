# Known flake — `move-live.browser.mjs` (PR #41 suite), documented separately from M10

- **Symptom:** passes 45/45 on some runs, 44/45 on others; a different timing-dependent check fails each time (seen: "M12 shows no fabricated amount", "driver desk loads from the real backend").
- **Cause (author's reading, not independently verified):** the test reads page text before the screen's data has loaded (e.g. body is just "Earnings" or "DRIVER DESK Hi …").
- **Product impact:** none observed; the same screens pass on rerun and in `move-live-states` (92/92).
- **Fix belongs to the suite owner:** wait for content before asserting. Assertions must not be loosened.
- **Relation to M10:** none. M10 acceptance uses `move-m10-a11y.browser.mjs`, `move-a11y.browser.mjs` and `move-journeys.browser.mjs` only.
