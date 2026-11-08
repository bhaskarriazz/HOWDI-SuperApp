# Q-012 Organisation verification — Priority 1 evidence (Claude Code, 8 Nov 2026)

Owner: Claude Code (session_01Px6cai2eGJBMCeQefeP25u). Branch `claude/q012-org-verify-p1-20261108`, based on `docs/q012-b2-correction-20261108` (6f5403c445fe1f3388a76d76b7464f6d2c6764de) per Claude Main's reservation condition (#74 comment 6720401121): the read-only dependency `apps/customer/tests/zen-journey.harness.mjs` exists on that branch and not on `86a17a7`. The customer **source** tree on this branch is byte-identical to `86a17a74602c4031899db81f5e75bdcca18f5ff4`; the build under test (`DIST`) is the `86a17a7` customer build (Vite 8.2.2).

Scope: the eight reserved test paths (#74 comment 6720272486, confirmed with condition in 6720401121). This batch delivers the harness and the three Priority 1 suites; the remaining four suite paths (sales, grocery, store-pos, hospitality) stay reserved and unimplemented. **Test-only, additive. No product file, no protected file, no backend, no `dist/`, no `node_modules` committed.**

## Files added
| Path | Purpose |
|---|---|
| `apps/customer/tests/zen-org.harness.mjs` | Space fixtures (ORG-AAA111 / ORG-BBB222), capability-aware synthetic API reproducing the base `need(ctx, …)` contract per `METHOD /path` (plan §1–§2), 403 `NOT_A_MEMBER` / 403 `NOT_ALLOWED` / 503 `ORG_NOT_READY` / 400 `SPACE_REQUIRED`, header-spoof report (family (a) carries `X-HOWDI-Space`, family (b) carries none), same-context account switch, Space-chip picker |
| `apps/customer/tests/zen-org-admin-ops.browser.mjs` | OAD008 · ORG014 · EMP008 · STR009 · STRPO1 · GRORET1 · HOTHK1 · HOTRS1 — gate states, viewer/manager/neither (ORG-02), EMP008 self vs HR (ORG-01), COR-2 housekeeping cancel cases, header spoof, account switch, stale response |
| `apps/customer/tests/zen-org-employee-hr.browser.mjs` | EMP006 · EMP007 · EMP011 · EMP012 · HRM002 · HRM005 · HRM006 · HRM007 · HRM008 · HRM010 · HRM013 · HRM014 — employee reads and self-service writes, HR reads and one write each, read-denial vs edit-denial splits, not-a-member, account switch |
| `apps/customer/tests/zen-org-pharmacy-web.browser.mjs` | MED002 · MED003 · MED011 · WEB002 · WEB004 · WEB009 · WEB010 · WEB015 · WEB016 · WEB017 — viewer reads, honesty (no sale/dispense/pay control; no publish/domain/premium control), edit denial, editor writes |

## Results — 12 runs, one Chromium process per width, serial (BROWSER-MOCK)
| Suite | 390 | 768 | 1280 | 1440 | Rows exercised |
|---|---|---|---|---|---|
| zen-org-admin-ops | 57/57 | 57/57 | 57/57 | 57/57 | OAD008, ORG014, EMP008, STR009, STRPO1, GRORET1, HOTHK1, HOTRS1 |
| zen-org-employee-hr | 37/37 | 37/37 | 37/37 | 37/37 | EMP006, EMP007, EMP011, EMP012, HRM002, HRM005, HRM006, HRM007, HRM008, HRM010, HRM013, HRM014 |
| zen-org-pharmacy-web | 30/30 | 30/30 | 30/30 | 30/30 | MED002, MED003, MED011, WEB002, WEB004, WEB009, WEB010, WEB015, WEB016, WEB017 |
| **Total** | 124 | 124 | 124 | 124 | **496 recorded checks, 0 FAIL, all 12 processes exit 0** (30 rows of the 86) |
Logs: `logs/<suite>-<width>.log` (PASS lines + summary only; no stderr); `logs/matrix-summary.log` is the run driver's per-run exit/count line. Screenshots: 40 PNG under `shots-<suite>/` (admin-ops 20, employee-hr 8, pharmacy-web 12). Checksums: `SHA256SUMS.txt`.

Development history: admin-ops first 390 run was 55/56 — the one failure was a test defect (`getByRole("button", {name:"Approve"})` also matched the "Approved" filter chip on GRORET1); fixed in the test with an exact-match option and an added detail-open check, no product change. employee-hr and pharmacy-web passed on their first run at every width. The first (55/56) admin-ops log is preserved in the reviewer scratch as `admin-ops-390.try1.log` and is not committed; its SHA-256 is recorded on #74.

## What each check proves and what it does not
- **Proves (mocked):** the screen renders each contract state the base server can return (ready / empty / 403 `NOT_ALLOWED` / 403 `NOT_A_MEMBER` / 503 on discovery / signed out), shows the server's refusal words, sends no write on read, carries `X-HOWDI-Space` on every Space-scoped call and none on `/spaces`, re-fetches after an account switch in the same context, discards a stale response after a Space switch, and sends the documented body on the one write exercised per screen.
- **Does not prove:** real server authorization, PostgreSQL row isolation, authenticated HTTP acceptance, approved-frame visual compliance (all these screens carry the "Proposal" pill and the "awaiting final visual acceptance" footer), pointer hit-testing or keyboard accessibility (clicks are Playwright clicks on role=button; no keyboard trace), or anything about the other 56 rows.
- **Observation OBS-ORG-01 (base behaviour, not accepted):** when `GET /api/v8/org/spaces` returns 503 `ORG_NOT_READY`, `useSpace` in `org.jsx` maps 404/501/503 to status `none`, so the Frame shows "You don't belong to an organisation yet" rather than an unavailable message. Recorded as what the base does; owner of `org.jsx` (Claude Main) to decide.

## Mandatory cases (plan §3.2) — where they run
1 Membership (`NOT_A_MEMBER`): admin-ops OAD008, employee-hr EMP007. 2 Header spoof on every Space-scoped call, none on `/spaces`: all three suites. 3 Same-context account switch A→B: admin-ops OAD008, employee-hr EMP007. 4 Stale response discarded after Space switch: admin-ops OAD008 (two Spaces, delayed first read). 5 Read vs edit denial: OAD008/ORG014 (structure.*), HRM002/HRM005/HRM013/HRM014/EMP006/HRM010 (hr2 capabilities), MED002 (pharm.*), WEB010 (web.*). 6 No write on read: asserted in every read scenario.

## Environment
Node v22.23.4 · Vite 8.2.2 · Playwright 1.63.0 (`/opt/node-tools/node_modules/playwright/index.mjs`) · Chromium build 1243 · `DIST=/home/user/HOWDISHOP/apps/customer/dist` (86a17a7 build) · command per run: `PLAYWRIGHT=… WIDTHS=<w> DIST=… SHOTS=<dir> timeout 700 node tests/zen-org-<suite>.browser.mjs`.

Standing gates preserved: Q-004 NO-GO · Q-005 HOLD · Q-007 HOLD · M0.1-C BLOCKED · MONEY_DISABLED=true. No merge, deploy, migration or payment change. Mocked evidence only.
## Test files at this commit (SHA-256, bytes)
- `apps/customer/tests/zen-org.harness.mjs` — 8d3cb27225c40a89d19287c567e55703ff857ce49d62f6b16aaa58ce4fdb87c3, 9634 B
- `apps/customer/tests/zen-org-admin-ops.browser.mjs` — a5b5493e4faf1a797c87bdaa748a2272f8411a5d2aeed8a85a2c774865a82b45, 20270 B
- `apps/customer/tests/zen-org-employee-hr.browser.mjs` — 99e808ea088b119923b7c081a994e4c4f0b86324c71ed134d74d296980d1edfe, 13575 B
- `apps/customer/tests/zen-org-pharmacy-web.browser.mjs` — 690c171e17bbb5eae7d51ada9e5f7a5bb4245531f7cf19869d2a09366903b6ae, 11986 B
