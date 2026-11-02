# Q-012-B · Customer account, activity and work slice · 2 Nov 2026

Branch: `q012-b/customer-journey-20261102` (from `origin/claude/zen-v2-completion` @ `5e14cbb`). Scope: `apps/customer` only. No backend edits, no merge, no deploy, no payments, no production data.

## What was missing

`node apps/customer/tests/zen-routes.test.mjs` failed on the base branch (20/21). The legacy→Zen routing table sent customers to nine Zen screens that no module registered, so those routes rendered nothing:

| Screen | Purpose | Owner file |
|---|---|---|
| G20 | Security & recovery | `home/extra/account.jsx` |
| G21 | Audiences & data (privacy) | `home/extra/account.jsx` |
| ADR1 | Address book | `home/extra/account.jsx` |
| RW01 | Rewards & cashback (preview) | `home/extra/account.jsx` |
| G22 | Activity & receipts | `home/extra/activity.jsx` |
| G23 | Help & legal / Safety | `home/extra/activity.jsx` |
| G25 | Activity timeline | `home/extra/activity.jsx` |
| WBK | Booking code → booking screen | `work/ZenWorkBook.jsx` |
| TA01 | Teacher application | `work/ZenWorkApply.jsx` (new) |

## What was built

Every screen calls only routes that exist in `backend/server.js` on the base branch. No new IDs were created. Existing Atlas and Zen IDs are unchanged.

| Screen | Data | Writes | States |
|---|---|---|---|
| G20 | `GET /api/security/sessions/me`, `GET /api/security/activity/me?limit=5` | none (session revoke has no route; the screen says so) | loading, empty, error + retry, signed-out prompt |
| G21 | `GET` / `PUT /api/privacy/preferences/me` | PUT on Save; Discard restores the saved values | dirty guard, saving, refusal keeps edits, offline message |
| ADR1 | `GET /api/addresses/me` | `POST /api/addresses`, `PUT /api/addresses/:id`, `POST /api/addresses/:id/default`, `DELETE /api/addresses/:id` | client validation mirrors server rules, confirm before remove, discard guard |
| RW01 | none | none | preview banner, nothing saved |
| G22 | `GET /api/orders/me` | none (tap opens SH06 in Shop) | All / Orders / Payments filter, empty, error + retry |
| G23 | navigation only | none | Help & legal and Safety topics; legal text not connected, and it says so |
| G25 | `GET /api/security/activity/me?limit=50` | none | type filter, empty, error + retry |
| WBK | `GET /api/v8/works/bookings/:code` | none | replaces itself with W04 / W06 / W07 by booking state; not-found; sign-in |
| TA01 | `GET /api/teacher/portal`, `PUT /api/teacher/profile`, `POST /api/teacher/profile/submit` | save draft; submit only on an explicit tap | dirty guard, server message shown on refused submit |

Shared additions in `home/homeShared.jsx`: `useApi` (keeps the last loaded data visible during a reload) and `errText` (offline, timeout and unconfirmed-save copy; never implies a save that did not happen).

## Verification

| Check | Result |
|---|---|
| `node apps/customer/tests/zen-routes.test.mjs` | 21/21 (was 20/21) |
| Other Node unit suites in `apps/customer/tests` and `src/components` | all pass; `move-render-isolation` 9/9 when dependencies are installed |
| `vite build` (scratch copy, same sources) | exit 0; existing chunk-size warning only |
| Browser functional run (Playwright, Chromium, fixture backend, 390 px and 1280 px) | 34/34 checks: loads, validation, PUT/POST/DELETE payloads, refusal handling, offline write not sent, navigation, WBK hand-over, TA01 save and submit |
| Responsive overflow (390, 768, 1280, 1440) on all nine screens | no horizontal overflow |

Browser checks ran against an in-memory fixture backend, not the real API or database. They prove the client contract, not server behaviour.

## Not built (register)

- **Session revoke** on G20: no route. Shown as a limitation on screen.
- **Rewards and cashback** (RW01): no customer rewards route on the base branch. Preview only.
- **Legal documents** (G23): no approved content or URLs. Shown as not connected.
- **Teacher identity check (KYC)**: separate step, not started from TA01. The screen says so.
- **G24 Personal & organisation**: not produced by any route; not built.
- **Q01–Q04, SM01, R01–R12, SV01–SV12**: registry hooks exist on the base branch; not built here.
- **Q-012-B B0–B6 journeys outside this slice**: onboarding and identity (INT/GID), Connect feed and messaging (CON), Shop checkout (SHP, sandbox), Spark (SPK), Move and Work booking flows, and Q-011 monetisation UI. None of these is started in this branch.
- **Backend**: no PostgreSQL run, no server test run for these routes. Contracts were read from `backend/server.js`.
- **Tracker**: screen tracker and Test Gates not updated (no write access from this session). Use this note as the source for those rows.
- **Pending review**: this branch has no PR yet; no independent review has been requested.

## R1 correction · account switch, logout and in-flight requests

Found in review of `c1a3898`: after an account switch the previous account's data stayed on screen for a frame, an unsaved teacher-form edit from account A was sent to the server under account B, and an open address form kept account A's text.

Fix (no other behaviour changed):
- `home/homeShared.jsx` `useApi`: each result is stamped with its account. Another account's data is never returned, including in the first frame after a switch.
- `v8/zen/ZenHost.jsx`: a Zen module remounts when the signed-in account changes or signs out, and its saved stack is cleared (`zenForgetStacks` in `ZenKit.jsx`). A context created for one account refuses to send requests once the account has changed; nothing leaves the device.

Regression: `apps/customer/tests/zen-harness/account_switch_test.py` (harness in the same folder; not shipped).

| Check | Before R1 | After R1 |
|---|---|---|
| T1 A→B: A's device gone at once | FAIL | PASS |
| T1 B's data not shown before it loads | PASS | PASS |
| T1 B's data loads; A's data never returns | PASS | PASS |
| T2 stale A response ignored after switch | PASS | PASS |
| T3 logout with a request in flight shows sign-in only | PASS | PASS |
| T4 dirty address form: A's text gone | PASS | PASS |
| T4 B sees only B's addresses | FAIL | PASS |
| T5 dirty teacher form: A's draft gone | FAIL | PASS |
| T5 nothing from A's form reaches the server under B | FAIL (A's PUT was sent as B) | PASS |
| T6 in-flight A write not shown under B | PASS | PASS |
| **Total** | **7/11** | **11/11** |

Also run after the fix: the 34-check functional suite (390 px and 1280 px) 34/34; `zen-routes.test.mjs` 21/21; the other Node suites pass; `move-render-isolation` 9/9; `vite build` exit 0.

Not covered by a browser test: the write guard that refuses requests from a stale context (code path only).
