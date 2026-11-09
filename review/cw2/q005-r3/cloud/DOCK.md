# CW2 Q-005 Dock production correction — 9 November 2026

Parent: `4bf905b4c7f4cb5a80d30bdd86ecda801ce861c2`.
Branch: `cw2/q005-r3-focus-patch-cloud-20261109`.
Authority: founder continue instruction and Issue #74 comment `6743298843`.

## Exact production change

Only `apps/customer/src/components/howdiDockItems.js`, within released `readDockItems` original lines 25–41. Before blob independently verified as `384163929bc197786e72e4058f6dfb4476ca8d7d`; after blob `57b55c9adfbecf2054d76406389baa79221a6e78`.

Persisted destinations must have six unique recognized string keys. Duplicate Connect can no longer replace Shop: invalid saved data falls back to the existing canonical defaults. Inherited property names and sparse entries are invalid too. Existing six-slot/one-Spark/center-slot checks remain. Valid user order, optional recognized shortcuts and personalized labels remain allowed; Spark retains its canonical label. No redesign or CSS change.

## Tests

- `dock.test.mjs`: 24 direct input/normalization regressions. Before: **18 PASS / 6 FAIL**. Production correction: **24 PASS / 0 FAIL**.
- `dock-browser.mjs`: actual mounted Dock component and its CSS in a synthetic loopback fixture, at 390px and 768px. Production correction: **22 PASS / 0 FAIL per width**, **44/44 total**, zero page errors.
- Browser cases: defaults; duplicate Connect; unknown key; malformed JSON; personalized unique order/labels; optional unique shortcuts. Tests inspect rendered keys and persisted output, fixed-center Spark, Shop Enter/touch dispatch, visible 44px Dock targets with no horizontal clipping, and Spark dialog.
- Before browser correction: **17 PASS / 5 FAIL per width**, **34 PASS / 10 FAIL total**, zero page errors. Full before/after browser evidence: `dock-results.json`. Unit and browser commands exit nonzero on regressions. Unit failures on the original source cover duplicate canonical/optional keys, three prototype property names, and sparse input.
- Syntax checks and `git diff --check`: PASS. Existing ZSheet patch and historical `results.json` are unchanged. The previous 48/48 scratch evidence is preserved, not presented as current integrated-source acceptance.

Reproduce from repository root using the existing isolated tooling directory:

```sh
node --test review/cw2/q005-r3/cloud/dock.test.mjs
CW2_TOOLS=/workspace/work/q005-tools CW2_RESULTS=/workspace/work/q005-dock-browser.json node review/cw2/q005-r3/cloud/dock-browser.mjs
```

The browser uses system `/usr/bin/chromium`; set `CHROMIUM` if necessary. `CW2_SCREENSHOTS` optionally saves screenshots. Tooling dependencies and install command remain documented in `README.md`. No package/lockfile changes.

To run the same assertions on the original byte-identical source without reverting production code:

```sh
git show 4bf905b4c7f4cb5a80d30bdd86ecda801ce861c2:apps/customer/src/components/howdiDockItems.js > /workspace/work/q005-dock-before.mjs
CW2_DOCK_SOURCE=/workspace/work/q005-dock-before.mjs node --test review/cw2/q005-r3/cloud/dock.test.mjs
CW2_TOOLS=/workspace/work/q005-tools CW2_DOCK_SOURCE=/workspace/work/q005-dock-before.mjs node review/cw2/q005-r3/cloud/dock-browser.mjs
```

## Remaining owner/source dependencies

**ZSheet:** current release covers only lines 169–179. Gemini must explicitly release the current-source equivalent of the entire ZSheet focus/keyboard/listener/cleanup effect (historical lines 174–202), including both initialization and later listener/cleanup hunks, with no collision attestation for each hunk. The proposed cleanup changes extend beyond the existing lease. Gemini must also supply accessible matching candidate source for reported blob `b128280c80e7cab2c2e57e9984237fe77fb89e8c`; the patch's historical blob is different (`3f6ea708fc50e41d642bd0b697d9a5eb006c79a7`). The full ZSheet patch remains unapplied.

**Story Share:** actual current-candidate measurements at 390/768 remain NOT RUN. Attempt to fetch `ZenKit.jsx` at Gemini's candidate `2d98b23d0e03e2c91311b8c6cff47987cd95ac70` through connected GitHub returned HTTP 404, “No commit found for the ref”. No accessible candidate bundle was supplied. Historical component measurements in the prior receipt are not substituted for current source. Obtain the candidate through an accessible unchanged branch/bundle, measure computed visible PostActions/StoryCreate/ShareSheet controls at both widths, then request separate exact CSS-region ownership clearance if the actual targets require correction. No Story CSS lease is inferred from the Dock release.

Full host navigation, integrated application builds and current Q-007 runtime are outside these isolated Dock tests. No backend, App.jsx, CSS, DB, main merge, deployment or payment changes. Q-004 NO-GO; Q-005 HOLD; Q-007 HOLD; M0.1-C BLOCKED; `MONEY_DISABLED=true`.
