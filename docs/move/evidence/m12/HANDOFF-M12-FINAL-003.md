# HOWDI-MOVE-M12-FINAL-HANDOFF-003 — M12 test-harness correction (CODE VERIFIED); overall Move acceptance OPEN

## Refs
| Item | Value |
|---|---|
| Correction branch | `claude-temp/move-m12-reliability` @ `85ea79b91737b0b3515453c64369831019549114` (parent `25548c8` -> `38fcf09` = PR #58 head) |
| Evidence branch (this) | `claude-temp/move-m12-evidence` — branches from 85ea79b, adds only `docs/move/evidence/m12/**` (no code) |
| Changed code file | `apps/customer/tests/move-live.browser.mjs` only (net vs PR #58 head: +4 / -2) |
| PRs #53 / #56 / #58 | draft, open, unmerged, heads untouched (6bdf161 / 105da83 / 38fcf09) |

## Evidence layout (`docs/move/evidence/m12/`)
01 unmodified suite x12 (2 failures: runs 1,5, M12 body "Earnings") · 02 first correction 25548c8 x20 (20/20 45/45) · 03 FINAL 85ea79b x20 (20/20 45/45, no TimeoutError/FAIL lines) incl. diffs and run.sh · 04 M12 state probes (mock API, axe; 29 pass / 1 advisory fail) · 05 scratch wait-fix experiment (20 runs, outside repo; M12 failed 0, M10 desk 2) · root-cause report.

## Hidden timeout swallowing — targeted paths
`ready()`, `open()` and `goScreen()` (lines 45-47) contain no `catch`: a screen that never leaves its loading skeleton now throws a Playwright TimeoutError.
Swallowing that REMAINS elsewhere in the file (pre-existing, not touched, outside the authorized scope): L19 backend health poll (retry loop, by design); L30 JSON.parse fallback; L49 `waitText` returns false by design (callers assert on it); L59, L64, L97 `waitForSelector(M03/M11).catch(()=>{})` after an action (the following assertions would fail if the screen did not appear); L92 DB-read fallback to stars:0 (assertion fails if rating missing); L104 `isDisabled().catch(()=>true)` (could mask a missing switch). Recommend founder decide whether to tighten L59/L64/L97/L104 in a separate task.

## Determinism
Fresh disposable DB (`..._preview`) and fresh real backend per run; users/sessions/tokens use random hex tags per run (no cross-run collisions); no shared fixtures between runs; no `Math.random`; one date derived from `Date.now()+90d` (licence expiry); 5 fixed `waitForTimeout` settles remain (lines 74,76,82,91,99) – pre-existing, not readiness gates for the fixed paths. Application behaviour not altered.

## Test-environment dependencies
Node >= 20 (ran 22.23.4) · PostgreSQL 16 reachable as superuser at `MOVE_PG_URL` (ran on port 54330; suite creates/drops its own `*_preview` database) · repo `node_modules` (vite, backend `pg` via backend/package.json) · Playwright with Chromium: `PLAYWRIGHT=<path>/playwright/index.mjs` (ran /opt/npm-tools/node_modules/playwright) · free local ports (auto) · backend started with `HOWDI_RIDES_PREVIEW=1` by the suite · no external network, no payments/HPay. 25 s per run; CPU contention raises API latency (the original race trigger).

## Independent replay
```
git fetch origin claude-temp/move-m12-reliability claude-temp/move-m12-evidence
git worktree add ../m12-replay 85ea79b91737b0b3515453c64369831019549114 && cd ../m12-replay
npm ci   # or reuse repo node_modules
pg_ctl -D <empty-initdb-dir> -o '-p 54330' start -w      # any PG16 superuser instance
cd apps/customer && node --check tests/move-live.browser.mjs
for i in $(seq 1 20); do MOVE_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres PLAYWRIGHT=<playwright index.mjs> timeout 300 node tests/move-live.browser.mjs > run-$i.log 2>&1; grep 'move-live:' run-$i.log; done
```
Expected each line: `move-live: 45 passed, 0 failed`. To reproduce the ORIGINAL flake: same loop at `38fcf09` (expect ~2/12 runs 44/45, failing "M12 shows no fabricated amount", body "Earnings"). Compare with `03-final-85ea79b/summary.txt`.

## Integration against PR #58
Test-only change; no merge performed. Options for Claude Main / founder (no action taken):
1. Cherry-pick into the PR #58 branch (modifies a frozen head — needs explicit authorization): `git checkout claude-temp/move-m09-m10-proposals && git cherry-pick 25548c8 85ea79b` (clean; both touch only `move-live.browser.mjs`, which PR #58 does not otherwise change).
2. Or merge `claude-temp/move-m12-reliability` into the base after PR #58, in a separate PR (must be created only with authorization).
3. Re-run the 20-run loop after integration; expect 45/45.
Conflicts: none expected (diff vs 38fcf09 is two helper lines + one added helper).

## Open Move gates (each independent of this result)
| Gate | Status |
|---|---|
| M12 test-harness timing | CODE VERIFIED (20/20 x2 batches) |
| Completed-ride list (M12 populated state) | OPEN — not independently verified |
| Out-of-order response handling (`refresh()` has no sequence guard) | OPEN — code-review observation only, not reproduced |
| Screen-reader loading announcement (shared `Screen` skeleton) | OPEN — proposal, needs separate approval |
| M10 master integration review (21bd42c) | OPEN — Claude Main |
| M09 Option B | BLOCKED — founder visual approval + Codex Main safety-document contract |
| Overall Move acceptance | OPEN |
