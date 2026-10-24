# Codex commit 30a7733 - file-level review (read-only)

Commit: `30a77330a0b4127998d72681e93d43e7272f0054`, 2026-10-16, "test(work): tolerate current bootstrap formatting", author Codex Main.
Verdict: **DO_NOT_MERGE**. It is a mass snapshot, not a reviewable delta, and a merge would undo current palette and navigation work.

## Why the parent diff is unavailable

`30a7733` is the shallow boundary of the worktree repo. Its parent `8db857d` is absent from the repo and from all 40 self-contained bundles, and no bundle carries it. Git therefore treats `30a7733` as a root. Its "files touched" figure of 222 is its full tree, not a change set. The same figure appears in `CODEX-BRANCH-CLASSIFICATION.csv`.

## What the 222-path tree contains

| Area | Paths | Identical to HEAD | Differ from HEAD |
|---|---|---|---|
| apps/customer | 113 | 95 | 18 |
| backend/tests | 79 | 55 | 24 |
| backend (non-test) | 15 | 7 | 8 |
| docs | 7 | 7 | 0 |
| .github | 2 | 2 | 0 |
| root (package, README, AGENTS, App.jsx, .gitignore) | 6 | 5 | 1 |
| **Total** | **222** | **171** | **51** |

Zero of the 222 paths are absent from HEAD. The tree is a subset of HEAD's 824 files. HEAD has 602 files that `30a7733` does not contain, and 0 files that `30a7733` has and HEAD lacks. A tree-level replacement with `30a7733` would therefore delete 602 files.

Diff stat `30a7733` to HEAD for the 51 differing paths: 2,765 insertions and 1,272 deletions in total (apps/customer 1,294/744; backend/tests 290/160; backend non-test 1,180/368).

## Palette (rendered visuals)

- `apps/customer/src/components/HowdiAuthScreen.css`: `30a7733` hard-codes `#fff` on `.hauth-field:focus-within`, `.hauth-alts button`, `.hauth-channels button`, and defines light-only auth tokens. HEAD replaces those three with `var(--ha-surface)`, adds dark-mode token overrides (`prefers-color-scheme` and `data-theme="dark"`), and adds `.hauth-root` dark background. Merging `30a7733` would drop the dark auth theme and reintroduce hard-coded white surfaces.
- `apps/customer/src/components/HowdiAuthPortal.jsx` (+109/-80) and `HowdiAuthScreen.jsx` (+5/-1): auth layout and sign-in flow. `30a7733` has the older layout; HEAD removes it from the auth path. In `App.jsx`, 255 lines exist only in `30a7733` (including 4 hard-coded `#fff` surfaces in the Connect profile and posts), and HEAD removes them.
- `apps/customer/src/App.css`: one addition in HEAD only (`.howdi-cart-checkout:disabled`). Low risk on its own.
- `apps/customer/src/howdi-shell-v2.css`: HEAD excludes `.zen-host` from the Home-shell hide rule, so Zen content stays visible. `30a7733` hides it. This changes what renders in the home shell.

## Navigation

- HEAD adds `AUTH-P0` full-screen authentication: `html.howdi-auth-open` hides the dock and header, and the auth root takes `top:0`. `30a7733` has none of these rules; its sign-in sits under the global header and dock.
- HEAD adds the Zen navigation layer: `v8/zen/zenRoutes.js` (routing table) and `zenNav` / `navStackRef` / `navBack` in `App.jsx`. `30a7733` has zero `zen` paths. Its `App.jsx` still uses the pre-Zen `hv14b-tabs`, `hv14b-desktop-nav`, and old application sheet, all removed in HEAD.
- Back-stack and global-route handling changed in `App.jsx` (`leaveGlobalRoute(replaceOnly)`, `routeSearchTarget`). Reverting these would change Back behaviour.

## Logic (non-visual)

- `apps/customer/src/v8/connect/common.jsx` (+3): network-state reporting hook (`reportRequest`). Logic, not visual.
- `apps/customer/src/main.jsx` (+15/-2): HEAD adds the launch intro, connection banner, applyPrefs before first paint and a DEV-only states sheet. Bootstrap logic. Check `applyPrefs` for any theme effect before porting.
- `backend/server.js` (+904/-349), `backend/works-v8.cjs`, `backend/v8-customer-gate.cjs`, `backend/learn-v8.cjs`, `backend/rides-v8.cjs`, `backend/security-batch1.cjs`: server logic and routes. These differ in HEAD and would need per-hunk review. Not visual.
- Backend tests (24 files) and browser tests (8 `apps/customer/tests/*.browser.mjs`): test expectations track the UI and would fail against the current palette and navigation.

## Before any merge or port

1. Recover parent `8db857d` (or the real change-set of `30a7733`) from the origin side of `codex/work-runtime-fixes` or `codex/phase2-postgres-ci-verification` so a true parent diff can be produced. Do not fetch without approval.
2. Do not merge or cherry-pick `30a7733` as a snapshot. Port individual backend hunks only after per-file review, and keep HEAD's auth tokens, dark theme, AUTH-P0 and Zen navigation.
3. Obtain explicit founder approval, per `HOWDI-FOUNDER-DECISIONS.md` item 7, before any merge.
4. If any UI hunk is ever ported, verify the auth screens in light and dark and the Back behaviour. Defer this check until after the port is decided.
