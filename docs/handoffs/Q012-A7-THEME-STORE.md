# Q-012-A7 — WBD-002 Theme store and WBD-003 Theme detail on the catalogue contract (Claude Code, 10 Nov 2026)

Branch `claude/q012a-site-studio`, on top of `82d8a9435afeaa00265790a4e256321e83e12edb`. Directive: #67 comment 6754266152. Frontend only, inside
`apps/customer/src/v8/zen/site-studio/` and its own browser harness. No backend, migration, protected shell file or `home/extra/` file is touched.

## Contract used (exists; nothing invented)
`GET /api/v8/org/web/studio/catalogue` — `studioCatalogue()` in `backend/org/org-website.cjs`, Codex `0194dcd755434e2d9e7043a7b6b4abe4e064f8d3`; needs `web.view`;
returns `{ templates, themes: [token…], premium: 'not_available', publishing: 'not_available' }`. `GET /api/v8/org/web/studio/drafts` (`listStudioDrafts`) gives each
draft's `theme`. There is no per-theme detail route, price or licence field for themes; the detail screen states only what the catalogue and the drafts say.

## What changed
| File | Change |
|---|---|
| `site-studio/SiteStudioTheme.jsx` | `useThemeStore` (catalogue + drafts, keyed by account and organisation, stale answers discarded, retry). WBD-002 lists the looks the server offers with real draft usage and a Details action; one card per look with actions beneath. WBD-003 moved here and made server-backed |
| `site-studio/WebRemaining.jsx` | static WBD-003 removed |
| `site-studio/siteStudioApi.mjs` | `catalogueLooks`, `premiumAvailable`, `publishingAvailable`, `draftsUsingLook`, `draftsNotUsingLook`, `catalogueFailure` |
| `site-studio/siteStudioApi.test.mjs` | 4 unit tests |
| `tests/browser/site-studio-q012a2/main.jsx` | double: `web.view` on catalogue and draft list, per-organisation catalogue, switches to fail, delay or remove the routes |
| `tests/browser/site-studio-q012a2/run-store.mjs` (new) | 36 browser checks |

Before: WBD-003 was static. It accepted any look from the link, made no request, and showed a free licence and price for a look whether or not the organisation was
offered it, signed in or not. WBD-002 read the catalogue but had no detail link, no usage, no distinction between "routes missing", "role refused" and "server error".

Now:
- **Read-only and tenant-scoped.** Looks are the tokens the server returns for the chosen organisation. A look not offered there gets "That look is not offered to
  this organisation." with no preview, licence or price.
- **Usage is real.** "Used by N of your M drafts" comes from the drafts read. If that read fails, usage is stated as unknown, never as zero.
- **Detail leads to the real action.** Each draft links to the theme customiser, where a look is changed and saved. Nothing is written from the store or detail.
- **States.** Signed out, loading (nothing rendered early), 500 with retry, 403 without `web.view`, 404 routes missing, empty catalogue, no drafts.
- **Unknown tokens.** A look the server offers but this app cannot draw is counted in a sentence and never shown or guessed at.
- **Premium** is described as available only on the exact server word; the buy control stays disabled either way.

## Tests run (Node v22.23.4, Vite 8.2.2, Playwright 1.63.0, Chromium 1243; contract double only)
| Command | Result |
|---|---|
| `node --test apps/customer/src/v8/zen/site-studio/*.test.mjs` | 67/67 (4 new) |
| `run-store.mjs` (new) | 36/36, exit 0 |
| `run.mjs` / `run-a4.mjs` / `run-a5.mjs` / `run-themes.mjs` (regression) | 47/47 · 24/24 · 28/28 · 49/49 |

`run-store.mjs` took five attempts. Three stops were test mistakes (button names, a hop screen that consumed an injected failure). One was a real defect in the new
store row: with two actions beside the title, the look's name was squeezed out of view at 390 px. Fixed by the card layout; a per-width check now guards it.
Evidence: `docs/handoffs/q012-a7-evidence/` (12 screenshots, runner log).

## Not proven / blockers
1. Contract double only: no authenticated HTTP, PostgreSQL or RLS acceptance.
2. Codex `0194dcd` is not on this branch, so against this branch's backend both screens show "not available on this server yet" (dependency 1).
3. No Site Studio screen is registered in the app shell (protected shell files; needs Claude Main).
4. No theme detail, price or licence data exists in the contract; premium themes need a Codex contract first.
5. Visuals are Zen V2 proposals pending founder review.

Gates unchanged: Q-004 NO-GO · Q-005 HOLD · Q-007 HOLD · M0.1-C BLOCKED · MONEY_DISABLED=true. No merge, deploy, migration or payment change.

## Addendum Q-012-A8 — My website (WEB-001) states each draft's look and reaches its screens
Verified missing first: the draft list showed only the starter id and save time, and offered only "Edit", although `GET studio/drafts` returns each draft's
`theme` and the customiser (WEB-007), device preview (WEB-016) and versions (WEB-017) all need a draft code that only this list has.
- `siteStudioApi.mjs` `draftSummaryLine()`: starter, look and save time; a token the app does not know reads "look not recognised by this app" (no default).
- `SiteStudioHub.jsx`: one card per draft with Edit, Look, Preview and Versions beneath, each named for the draft (`aria-label`). Nothing is changed from the list.
- Already implemented, so left alone: the five-draft limit message and disabled "Start a new website".
- Tests: 1 unit test (68/68 in the folder); 7 checks added to `run.mjs` (54/54), including 390 and 1280 px. Regression: `run-a4` 24/24, `run-a5` 28/28,
  `run-themes` 49/49, `run-store` 36/36. Contract double only. Evidence: `docs/handoffs/q012-a8-evidence/`.
- The first runs failed on two test mistakes (a harness button also named "Edit…", an upper-case starter id); no product defect was found.
