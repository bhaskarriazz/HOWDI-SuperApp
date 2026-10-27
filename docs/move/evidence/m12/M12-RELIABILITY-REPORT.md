# HOWDI-MOVE-M12-RELIABILITY-001 — M12 investigation report
Status: INVESTIGATION COMPLETE — NO REPO CHANGES, NO COMMITS/PRs — AWAITING FOUNDER AUTHORIZATION FOR ANY CORRECTION
Date: 27 Oct 2026 · Code under test: branch `claude-temp/move-m09-m10-proposals` @ 38fcf09 (includes PR #41 suite, PR #56/#58 changes). Worktree clean before and after (`git status` = 0 entries).

## 1. Verdict
**Root cause: TEST TIMING RACE in the `move-live` suite. Not an application defect.**
`goScreen()` in `apps/customer/tests/move-live.browser.mjs` (line 45) waits only for `[data-testid="M12"]`. `Screen` (moveCore.jsx) renders that wrapper immediately, with a loading skeleton (`aria-busy="true"`) inside it, and fills in content only after `GET /config` + `GET /` resolve. The M12 check (line 86-87) reads `body.innerText` straight away. If the API answer has not landed yet, the page text is just "Earnings" and the assertion fails. If it has landed, the test passes.
Same class affects other checks that read the page right after `open()`/`goScreen()` (observed: "driver desk loads from the real backend: online, no offers", line 53).

## 2. Reproduction (exact commands)
Postgres on port 54330 (disposable), then, from `apps/customer`:
`MOVE_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres PLAYWRIGHT=/opt/npm-tools/node_modules/playwright/index.mjs timeout 300 node tests/move-live.browser.mjs`
Loop used: `scratchpad/m12/loop.sh base 12` (unmodified suite).
| Experiment | Runs | 45/45 | 44/45 | Failing check |
|---|---|---|---|---|
| A. Unmodified PR #41 suite | 12 | 10 | 2 (runs 1, 5) | M12 "no fabricated amount" — body was `"Earnings"` only |
| B. Scratch copy (outside repo) with goScreen additionally waiting until no `[aria-busy=true]` | 20 | 18 | 2 (runs 1, 6) | **M12 failures: 0/20.** Remaining: M10 "driver desk loads…" (read before desk content landed — same race, different call site, `open()` not patched) |
Intermittent rate ≈ 17% (A) on this machine; the 44/45 vs 45/45 pattern is reproduced exactly. Raw logs: `base-1..12.log`, `base-summary.txt`, `fix-1..20.log`, `fix-summary.txt`.

## 3. Root-cause classification
| Candidate | Finding |
|---|---|
| Test timing | **CONFIRMED (primary).** Failure body is the skeleton state; waiting for the skeleton to clear removes all M12 failures (0/20). |
| Async state handling (app) | Not a defect for the flake. Loading → content works as designed. Latent note: `refresh()` has no sequence/abort guard, so two overlapping refreshes (poll + manual) could resolve out of order. Not reproduced; code-review observation only. |
| Test infrastructure | Contributing only: shared CPU/real backend makes the API latency vary, exposing the race. Not the cause. |
| Application defect | None found for the flake. |

## 4. M12 state matrix (mock rides API + Playwright route delay/failure; axe WCAG 2 A/AA; probe `m12-states.mjs`, log `m12-states.log`: 29 PASS / 1 FAIL)
| State | Check | Result |
|---|---|---|
| Loading | Skeleton shown, `aria-busy`, no fabricated amount | PASS |
| Loading | axe | PASS |
| Loading | Loading announced to assistive tech (live region / name) | **FAIL (advisory)** — skeleton has `aria-busy` only; no `role=status`/accessible name. axe does not flag it. |
| Empty | "No completed rides yet…", payouts-not-connected copy, no ₹4,380 | PASS |
| Empty | axe at 390/768/1280/1440, no horizontal overflow | PASS (4/4) |
| Error | `role=alert` note + Retry, no stale/fabricated data (390, 1280) | PASS |
| Error | axe (390, 1280) | PASS |
| Retry | Recovers to content, error cleared, axe after recovery (390, 1280) | PASS |
| Stale | M12 does **not poll** (no `usePoll`), so a stale note cannot occur on M12 | NOT TESTABLE on M12 (by design) |
| Stale | Same mechanism on M10: poll failure → stale note (`role=alert`), last data kept, Retry clears it, axe | PASS |
| Offline | No false error; last data kept (polling skipped) | PASS |
| Populated list with completed rides | Not probed in mock; only covered by the live suite assertion | NOT TESTED independently |
| Stale-response ordering (out-of-order refresh) | Code-review only | NOT TESTED |
| Page errors | none in any state | PASS |

## 5. Impact on approved Move screens / accessibility
- No approved visual, shared component or token is affected; no Zen V2 change is implied.
- M10 Option A contrast fix and the M10 a11y evidence are unaffected.
- One advisory a11y item: loading skeleton is silent to screen readers (applies to every `Screen`, not M12 only). Not an axe violation; fixing it touches shared `Screen` code, so it needs separate authorization.
- Product observation: M12 does not refresh while open (earnings update only when provider data is refreshed elsewhere).

## 6. Proposed minimal correction (NOT implemented; needs founder approval)
Test-only, no application code: in `apps/customer/tests/move-live.browser.mjs`, make `goScreen` (line 45) and `open` (screen entry) also wait for the screen to leave the loading state (`waitForFunction(() => !document.querySelector('[aria-busy=true]'))`), or assert via the existing `waitText` helper. Do not loosen assertions. Expected: M12 flake 0; M10 "driver desk" flake removed once `open()` gets the same wait. Validate with ≥20 consecutive unmodified-assertion runs. The shared `move-live.lib.mjs` `goScreen` already adds a 400 ms sleep; it is a weaker mitigation and should use the same condition.
Optional (separate approval): add `role="status"` + visually-hidden "Loading…" to the `Screen` skeleton (shared code).

## 7. Remaining blockers
1. Founder authorization of the test-only correction scope (§6).
2. Claude Main independent integration review of M10 (commit 21bd42c) — pending.
3. Populated M12 list state is not independently probed.
4. M09 Option B (visual approval + Codex Main safety-document contract) — unchanged.
Postgres (port 54330) stopped; scratch files are in the scratchpad only.
