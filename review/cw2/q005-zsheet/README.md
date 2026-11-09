# CW2 Q-005 complete ZSheet focus correction

Authority: founder continuation and Issue #74 comment 6743949581, Gemini full ZSheet component/effect release. Branch `cw2/q005-story-touch-20261109`; follows the separate Story CSS commit.

## Current-source retrieval and comparison

The beta branch/history remains unpublished, but the exact owner-reported ZenKit **blob is now accessible** through connected GitHub's blob API. Retrieved from `bhaskarriazz/HOWDI-SuperApp` and independently hashed: `b128280c80e7cab2c2e57e9984237fe77fb89e8c`. Exact bytes are preserved as `source/ZenKit-b128.jsx` for reproducibility; it is a review preimage, not a second production kit.

The current candidate's ZSheet only registers its close function in SHEETS, handles topmost Escape and unregisters on cleanup. It has no section ref, initial focus, Tab/Shift+Tab containment or opener restoration. Therefore the historical patch for `3f6ea708fc50e41d642bd0b697d9a5eb006c79a7` was not applied blindly to this blob.

The production `apps/customer/src/v8/zen/ZenKit.jsx` retains the existing CW2 ancestry and every byte outside its ZSheet function. Only missing focus corrections are added to that component. A component-scoped selector makes the corrected function portable to the current candidate without altering its other exports. The existing historical module-level selector remains untouched outside the released function.

`current-source.patch` is a separate selective-integration patch against the exact current candidate blob. It adds the missing initial focus, Tab/Shift+Tab wrapping, opener retention, synchronous topmost focusin containment, safe surviving-parent fallback for disabled/removed openers, and cleanup. Non-top cleanup does not steal focus. Existing topmost Escape and shell close registration are preserved. Candidate before/after comparison proves all other bytes unchanged.

- Historical CW2 module before: `3f6ea708fc50e41d642bd0b697d9a5eb006c79a7`.
- CW2 production module after: `d4049ff481ad10f22196de0626f325b5b365260d`.
- Exact current-candidate module before: `b128280c80e7cab2c2e57e9984237fe77fb89e8c`.
- Exact current-candidate module after applying the selective patch: `c8ef03e7ed1c6614a4ed97ce5424ea094ca06b9f`.

The two corrected modules differ outside ZSheet because their original source histories differ. Their corrected ZSheet functions are byte-identical. No App.jsx changes, other-export replacement or beta branch write.

## Source-pinned browser verification

`browser.mjs` independently checks the preimage hash, applies the candidate patch to a temporary exact-byte copy, compares complete corrected components, and asserts outside-component identity against both source parents before launching Chromium. The exact modules are loaded at their production import location via Vite, preserving actual dependencies, CSS and portals. No backend or authenticated HTTP.

New equivalent 12-case campaign at each of 390/768/1280/1440:

| Module | PASS | FAIL |
| --- | ---: | ---: |
| Exact current candidate before | 12 | 36 |
| Exact candidate with correction | 48 | 0 |
| Actual CW2 production source | 48 | 0 |

Zero page errors. Cases cover initial parent/child focus, nested forward/reverse Tab wrapping, externally programmatic background focus containment, topmost Escape, live child opener restoration, disabled/removed child opener fallback, surviving-parent Tab wrapping, final page opener restoration and removal of the focus listener after final close. Per-case evidence and exact source blobs: `results.json`.

These are newly authored equivalent checks, not recovery of the unavailable original `4105218` runner. Original isolated patch and 48/48 evidence under `review/cw2/q005-r3/cloud/` remain unchanged. The source-pinned corrected-candidate run is an isolated module verification, not full beta integration or release acceptance.

```sh
CW2_TOOLS=/workspace/work/q005-tools CW2_RESULTS=/workspace/work/zsheet-current-results.json node review/cw2/q005-zsheet/browser.mjs
```

Uses existing isolated Vite/React/Playwright tooling, system Chromium and the existing synthetic nested-sheet fixture. No package/lockfile changes. Syntax checks and `git diff --check` pass. Source comparison assertions execute as part of the runner.

## Gemini selective integration

Apply `current-source.patch` only when current ZenKit still hashes to `b128280c80e7cab2c2e57e9984237fe77fb89e8c`; verify resulting `c8ef03e7...` blob. If candidate source has advanced, compare the component and retest instead. Integrate the preceding two-selector Story CSS commit separately after comparing CSS source. No remaining ownership/access blocker for this component correction; independent full-beta integration remains pending with Gemini.

Q-005 HOLD; Q-004 NO-GO; Q-007 HOLD; M0.1-C BLOCKED; MONEY_DISABLED=true. No main merge, deployment, DB or money operations. No final GO claim.
