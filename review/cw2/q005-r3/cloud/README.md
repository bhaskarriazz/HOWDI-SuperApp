# CW2 Q-005-R3 cloud correction artifact — 9 November 2026

Implementation handoff, not integration acceptance. Authority: Issue #69 comment 6741279134 and Issue #74 comments 6741902979 / 6742049893.

## Source custody

- Isolated branch: `cw2/q005-r3-focus-patch-cloud-20261109`.
- Exact parent: `ad99ec7c26772d044e2eb633f1360b896b4a72f9` (fetchable original FE3 correction chain).
- Protected preimage: `apps/customer/src/v8/zen/ZenKit.jsx`, Git blob `3f6ea708fc50e41d642bd0b697d9a5eb006c79a7`.
- No explicit Gemini current-writer/no-collision release was present in the fetched Issue #69/#74 comments. No protected production source was edited. This branch adds only this CW2-owned review directory.
- Original `4105218c0df978a3e891c9069e3ddb169dad2236` is unavailable: actual cloud `git cat-file -t` attempted lazy fetch and returned `upload-pack: not our ref`. Its original 48-case runner is NOT recovered or run. These are NEW equivalent tests; matching case count does not establish original-suite provenance.

## Implemented proposal

`zsheet-focus.patch` is a portable, unapplied patch against the exact preimage. It adds topmost-only synchronous focusin containment, visible/enabled target selection, parent fallback on unavailable child opener, and listener cleanup. Non-top sheet cleanup does not steal focus. Existing keyboard logic and valid opener restoration remain. All changes are inside ZSheet's existing effect; no CSS, routes, global tokens or backend changes.

`run.mjs` verifies the preimage, applies the patch only to a temporary copy under `CW2_SCRATCH` (default `/workspace/work`), and serves the proposed module through a Vite in-memory override. Original relative imports and production component/CSS are used. Scratch copy is removed after the run. Production source on disk remains unchanged.

## Actual validation

Node v24.22.1, React/React DOM 19.2.8, Vite 8.2.2, Playwright 1.63.0, system Chromium; loopback-only fixtures, synthetic data, serial browser process.

- Newly authored ZSheet checks, 390/768/1280/1440: baseline **36 PASS / 12 FAIL**, proposed patch **48 PASS / 0 FAIL**. Each width: baseline 9/12, proposed 12/12.
- Baseline failures at each width: programmatic background focus, disabled child opener fallback, removed child opener fallback.
- Positive checks: initial parent/child focus, forward/reverse child Tab wrap, topmost Escape, live child opener restoration, surviving-parent Tab wrap, final page opener restoration, removal of containment after final close.
- Mobile actual Dock + legacy Stories components, 390/768: **18 PASS / 4 FAIL**. Passing checks include six default destinations, no Home dock item, Spark within 3px of centre, 44px Dock buttons, Shop keyboard/touch dispatch, Spark dialog, Story Share keyboard callback and controlled audience selection.
- Mobile failures: duplicated saved Connect replaces Shop at both widths; both measured Story Share buttons have 38px height at both widths (widths 68.4375px / 86.4375px). The explicit 44px target assertion fails. These source defects are not corrected by this patch.
- Zero browser page errors. Full per-case output and measurements: `results.json`. Overall runner exit **1** accurately reflects the four mobile failures.
- `node --check run.mjs`, `git apply --check zsheet-focus.patch`, `git diff --check`: PASS. Protected source diff against HEAD: empty.

## Reproduce

Install exact tooling into an isolated directory outside the checkout (no changes to repository lockfiles):

```sh
npm install --prefix /workspace/work/q005-tools --no-audit --no-fund react@19.2.8 react-dom@19.2.8 vite@8.2.2 playwright@1.63.0
CW2_TOOLS=/workspace/work/q005-tools CW2_RESULTS=/workspace/work/q005-results.json node review/cw2/q005-r3/cloud/run.mjs
```

Set `CHROMIUM` if system Chromium is elsewhere. Expected exit 1 until the separate mobile defects are fixed; inspect the distinct baseline/proposed/mobile totals. Assertions are not weakened to make the complete run green.

## Exact remaining dependency and handoff to Gemini

Gemini/current writer must attest no concurrent tracked/untracked edits or pending claims and release **only** ZSheet's focus effect (original lines 174–202, plus inserted adjacent helpers inside that effect), naming the matching blob above or providing the current candidate preimage. Only then can this bounded proposal be applied to protected source and retested on that source. This patch is not applied or Q-007-integrated.

The duplicate Dock finding supports the existing bounded `howdiDockItems.js` `readDockItems` lines 25–41 release request; no Dock source change or expanded ownership claim is made. Story Share measurements concern the accessible historical component at this base, not Gemini's unavailable local `d7f9fd8` Reshare candidate. Full host logo-to-Home navigation, contact-picker targets, complete current Reshare validation/dynamic audiences, dark-mode visuals and full application builds were NOT RUN. No screenshots/visual acceptance claimed.

Q-004 NO-GO; Q-005 HOLD; Q-007 HOLD; M0.1-C BLOCKED; `MONEY_DISABLED=true`. No Help/Trust rebuild, backend/DB/migration/payment operations, other-agent source edits, remote branch modification, merge or deployment.
