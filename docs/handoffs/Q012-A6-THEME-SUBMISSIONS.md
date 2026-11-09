# Q-012-A6 — WBD-007 creator theme submissions (Claude Code, 9 Nov 2026)

Branch `claude/q012a-site-studio`, on top of `4ccd27632e329fcf3f3ce4f7f28e84df70ae09a9`. Frontend only, inside `apps/customer/src/v8/zen/site-studio/` and its
own browser harness. No backend, migration, protected file (`App.jsx`, `ZenHost.jsx`, `ZenKit.jsx`, `v8/connect/*`) or `home/extra/` file is touched.

## What was missing
WBD-007 "Theme developer studio" was a static hub saying "theme submission is not connected yet". Codex Main had since published the
theme-submission contract (`9d60474`, handoff `Q012-C6-WEBSITE-STUDIO-THEME-SUBMISSIONS.md`, which names Claude Code as the frontend owner). Nothing called it.

## What is implemented
| File | Purpose |
|---|---|
| `site-studio/themeSubmissionApi.mjs` (new) | Paths; field rules mirroring `validateThemeSubmission` (name 1–80, eight categories, description 20–1000 on one line, `original`/`licensed`, holder ≤120, HTTPS source ≤300 with no credentials or localhost, licensed needs both, declaration must be `true`); wire body limited to the allowed keys; retry-safe request key (same details → same key, changed details → new key); record parser that drops malformed rows; series grouping; plain-word messages for every documented error code |
| `site-studio/ThemeSubmissions.jsx` (new) | WBD-007 screen: own submissions in the chosen organisation, new submission, revise the latest record, per-series history, withdraw with a confirmation step, and the six creator proposals that were already listed |
| `site-studio/WebRemaining.jsx` | WBD-007 now comes from `ThemeSubmissions.jsx` (static hub removed) |
| `site-studio/themeSubmissionApi.test.mjs` (new) | 13 unit tests |
| `tests/browser/site-studio-q012a2/main.jsx` | Contract double for the five routes, written from the backend source; two more test accounts (view-only, no website role) |
| `tests/browser/site-studio-q012a2/run-themes.mjs` (new) | 49 browser checks |
| `tests/browser/site-studio-q012a2/run-a5.mjs` | WBD-007 removed from the "unavailable screens make zero backend calls" list (it is now server-backed) |

Behaviour that matters:
- **No simulated persistence.** A submission is shown as recorded only after the server answers. If the routes are missing (404 on the list read, which is the case on
  this branch's backend) the screen says so and offers no form. A dropped connection is reported as unconfirmed, not as success.
- **Retry cannot duplicate.** An unconfirmed attempt keeps its request key; pressing submit again with the same details sends the same key and the server answers
  idempotently. Changed details get a new key, so the server's 409 `IDEMPOTENCY_KEY_REUSED` is not provoked.
- **Account and organisation isolation.** The workspace is keyed by account + organisation; switching either discards the list, the open form, typed text and any
  pending key. A late list answer for the previous account is discarded. Nothing is written to browser storage.
- **Permissions come from the server.** `web.view` is needed to list, `web.edit` to submit, revise or withdraw; a refusal is shown in words and nothing is inferred
  from role labels. The list is caller-owned: another member of the same organisation does not see it.
- **Honesty.** Text metadata only: no file input, no price, no publish, sell or pay control. The screen states that HOWDI has not verified the declared rights and
  that the review outcome is not shown in the app (staff review is a separate Admin contract).
- **Accessibility.** Each field's hint and error sit outside its `<label>` and are linked with `aria-describedby`; invalid fields carry `aria-invalid`; errors use
  `role="alert"`; the declaration is never pre-filled on a revision.

## Tests run (9 Nov 2026; Node v22.23.4, Vite 8.2.2, Playwright 1.63.0, Chromium 1243)
| Command | Result |
|---|---|
| `node --test apps/customer/src/v8/zen/site-studio/*.test.mjs` | 61/61 (48 existing + 13 new) |
| `run-themes.mjs` | 49/49, exit 0 |
| `run.mjs` / `run-a4.mjs` / `run-a5.mjs` (regression) | 47/47 · 24/24 · 25/25, exit 0 |
| `vite build apps/customer` | builds; output not committed |

`run-themes.mjs` was not green first time. Three stops were test-locator problems (label matching once a field holds text, the kit's styled checkbox, a series
renamed by the test's own "changed elsewhere" step). Two were real defects in the new code, both fixed before this commit: field errors were inside the `<label>`,
and the history of a series was not re-read after a revision.

## Not proven / gaps
1. **Contract double only.** No authenticated HTTP, PostgreSQL, RLS, idempotency race or cross-tenant acceptance. Migration 0035 is not applied anywhere by this work.
2. **Backend not on this branch** (dependency 1a in `Q012A-INTEGRATION-DEPENDENCIES.md`), so against this branch's backend WBD-007 shows the honest unavailable state.
3. **Not reachable from the app shell.** No Site Studio screen is registered outside `site-studio/` (registration lives in protected shell files). Needs Claude Main.
4. **No review outcome.** The contract returns `pending_review` only; approval, rejection and catalogue listing need the separate Admin contract.
5. **Visuals** are Zen V2 proposals pending founder review ("Proposal" pill kept); screenshots are sanity captures, not approved-frame comparisons.

Gates unchanged: Q-004 NO-GO · Q-005 HOLD · Q-007 HOLD · M0.1-C BLOCKED · MONEY_DISABLED=true. No merge, deploy, migration or payment change.

## Addendum — checkpoint notes for version management (WEB-008, WEB-017)
The Studio contract accepts an optional note on a checkpoint (`POST studio/versions`, `plain()` 1–120 characters, no `<` or `>`), but no screen sent one, so every
version in the history read "Studio draft checkpoint" and versions could not be told apart before restoring.
- `siteStudioApi.mjs` `checkpointNote()` applies the backend rule locally (trimmed; empty means no note; over 120 or containing `<` `>` is refused in words, never cut).
- `studioDraftHook.jsx` `checkpoint(note)` sends the note, reports a refused note without sending, and resolves `true` only on a confirmed checkpoint.
- `SiteStudio.jsx` `CheckpointControl` (note field + "Save checkpoint") is used by the page editor (WEB-008) and Publish & versions (WEB-017). The typed note stays on
  screen until the server confirms.
- Tests: 2 unit tests added (`siteStudioApi.test.mjs`, 63/63 in the folder); 3 browser checks added to `run-a5.mjs` (28/28). Regression: `run` 47/47, `run-a4` 24/24,
  `run-themes` 49/49. Contract double only.
Not possible with the current contract: previewing a version before restoring it (the versions list returns number, note and time only).
