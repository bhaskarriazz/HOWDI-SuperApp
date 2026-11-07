# Q-012 frontend Batch 2 — test-only journey verification (Claude Code, 7 Nov 2026)

Tree under test: customer app at `86a17a74602c4031899db81f5e75bdcca18f5ff4` (identical customer tree on review `4c19d4e`). Branch: `claude/q012-fe-verify-20261107` (base `86a17a7`, Batch 1 commit `ffd2f79` preserved). **No product file changed**: this batch adds four test files and three documents only.

## Files added
| File | Purpose |
|---|---|
| `apps/customer/tests/zen-journey.harness.mjs` | shared harness: built app served from DIST, every API mocked by `page.route`, deep links `#zenmod=<area>&zen=<SCREEN>`, PASS/FAIL lines, screenshots, header capture (`X-HOWDI-Space`) |
| `apps/customer/tests/zen-worker-journey.browser.mjs` | A. Worker journey: W09 onboarding/eligibility (signed out · no @handle · fresh skills step · submitted/locked · approved), W10 desk (not a worker · verification pending with server refusal of going online · live with one offer), W12 earnings honesty |
| `apps/customer/tests/zen-move-journey.browser.mjs` | B. Move journey: M01 (signed out · `NEED_HANDLE` 409 · open zone · no enabled class → M08), M02 quotes only, M07 Send-items preview gate, M09 partner apply (fresh · submitted), M10 desk (no application · approved offline), M12 earnings preview |
| `apps/customer/tests/zen-school-journey.browser.mjs` | C/D. Teacher/student/guardian + School screens: CA04 five gate states and two-school switch, CA01/CA08 student Today, CA03 → SC02, CA07 guardian, SC05 invite preview → contact code → claim → CA07, CAHUB → SCX00, L09, SchoolMore live vs pending (EDU004, ENR005, INS003, STU007, INS008, EDU018), SC01/SC03/SC04, CA05/CA06/CA09, CAD1 (≥1280) |

Run: `npm run build && PLAYWRIGHT=<playwright>/index.mjs WIDTHS=<w> DIST=<dist> SHOTS=<dir> node apps/customer/tests/<suite>.browser.mjs` — one process per width (a single process across four widths closed its Chromium twice on 7 Nov; harness note, not product).

## Results — mocked API, built app, Chromium (BROWSER-MOCK)
| Suite | 390 | 768 | 1280 | 1440 | Checks per width |
|---|---|---|---|---|---|
| zen-worker-journey | 30/30 | 30/30 | 30/30 | 30/30 | 30 |
| zen-move-journey | 36/36 | 36/36 | 36/36 | 36/36 | 36 |
| zen-school-journey | 74/74 | 74/74 | 78/78 | 78/78 | 74 (76 at ≥1280 with CAD1) |
Logs: `evidence/b2/<suite>-<width>.log`; screenshots: `evidence/b2/shots-<suite>/<SCREEN>-<width>.png`; checksums: `evidence/SHA256SUMS.txt`.

## Mocked versus real-backend classification
- **Mocked (this batch):** every assertion above. The mocks reproduce the documented shapes of `works-v8-onboarding.cjs`, `works-v8.cjs`, `rides-v8.cjs`, `org-routes-v8.cjs` (`/spaces`) and `school-routes-v8.cjs`, including the refusals (`NEED_HANDLE` 409, `NOT_VERIFIED` 409, `NOT_ALLOWED`/404, `ORG_NOT_READY` 503). A mocked PASS proves the screen's handling of that contract, not that the server returns it.
- **Real backend (not run in this batch):** `school-pg` 53/53 and `org-pg` 213 (6 Nov, Q-014B evidence), `works-*-pg`, `rides-driver-pg` 50/0, `move-admin-rides` 37/0 as recorded in `docs/handover/HOWDI-OPEN-DEFECTS.md`. No authenticated HTTP run against a live server exists for these journeys; none is claimed.
- **Blocked by absent contracts (asserted as honest UI, never simulated as success):** worker payouts/statements and quote sending (W12, W11); Send items (M07, no `/send` route); ride payouts (M12); live classes (L09); guardian consent for new enrolments and the other ENR/EDU/INS pending screens (SchoolMore `WHY` copy); School public admissions page (CA05 "Not built yet"); Org setup CFG001–010.
- **Preview gate preserved:** `PREVIEW_MSG` / `SAFETY_MSG` paths (M07 Book, M08 Notify me, M10 SOS/Share trip, M09 bank payouts) are asserted to send nothing.
- **No ride operation performed:** no `/bookings`, `/accept`, `/start`, `/complete`, `/availability` or `/submit` call is made; M02 requests quotes only and the Book button is asserted present, not pressed.

## Known failures preserved (not touched)
- `howdi-search-contract.test.mjs`: 3 unit failures (`type` vs `types`) — pre-existing on `86a17a7`, Global Search owner (Codex Main authored the test file).
- `howdi-learn-v8.browser.mjs`: 24/36 — 12 standing assertions (`LEGACY-LEARN-V8-01..03`) kept failing by the suite's own design; Codex Main authored the test file.

## Baseline compatibility: `86a17a7` versus `94e1455`
- `94e1455946c12454ddd73af623d5241a7ef4f66b` (Claude Main's FE-3 host-wiring commit) is **not reachable** from this checkout (HOWDISHOP clone) and the HOWDI-SuperApp API returns "no commit found" for it, so it could not be fetched or diffed here. The same holds for `ae4d974` and `ad99ec7`.
- Assessment by scope: FE-3 wires `sessionBoundary={connectSessionBoundary}` at the protected `App.jsx` Spaces mount and touches `v8/connect/*`. This batch imports **no product module**; it drives the built shell through the dock, the hash deep-link host (`ZenHashHost`) and `localStorage` session keys (`howdiUser`, `howdiSessionToken`). Those surfaces are untouched by the described FE-3 change, so the suites should run unchanged on `94e1455`. Two things could differ and must be re-checked by whoever holds that tree: (1) if FE-3 changes how the shell bootstraps a stored session, `open()` in the harness may need the new key or a boundary id; (2) Connect-side mocks are not part of these suites, so FE-3's request gate does not affect them. Until a run on `94e1455` is recorded, compatibility is **asserted by construction, not verified**.

## File ownership and conflict check (git history of `86a17a7`)
- The four new files did not exist on `86a17a7`; nothing tracked is modified.
- `apps/customer/tests`: Claude Main has touched only `connect-*`, `howdi-nav-freeze`, `howdi-side-rail`, `message-list-state`, `zen-xa-collision`; Codex Main only `howdi-*`, `move-*`, `lib/*`. None of those files is edited here.
- Excluded paths untouched: `App.jsx`, `ZenKit.jsx`, all `v8/connect/*`, held Work lifecycle files (W02, W04–W08, W11, WP01, T01–T04, R10 — the worker suite reads W09/W10/W12 only and never drives a lifecycle action), payments, backend.
- Push: not performed (no remote or branch authorised). Canonical repository reference: `bhaskarriazz/HOWDI-SuperApp`.

## No pixel comparison
No approved-frame asset is in the repository; screenshots are evidence of what rendered, not a comparison against the approved composition.
