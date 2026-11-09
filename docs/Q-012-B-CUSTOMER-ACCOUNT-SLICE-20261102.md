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

## R2 · customer journeys, ended sessions and account isolation (10 Nov 2026)

Commits: `4c0bd2e` (fix), `d7cb09a` (journey fixtures), and this note with the harness update. Fixture browser only; the
backend is a stateful in-memory mock. This is not authenticated HTTP or PostgreSQL evidence.

Found and fixed (unprotected files only):
- **Ended session while the app is open.** The app checked the session only at start-up. A member whose session was revoked
  or expired stayed "signed in" with "Session expired · Try again" on every screen. Now `v8/zen/sessionEnded.js`, started by
  the shared transport `zenApi.js` for a READ refused with 401, asks the server once. Only if the session itself is refused does
  it sign out: token, member and account caches are removed and the app reloads onto sign-in. A single refused endpoint, a
  server error or being offline never signs anyone out. Writes never start it.
- **Loader account key** (`home/homeShared.jsx` `useApi`): keyed on fields the server actually sends. Before, two new accounts
  with no handle were both `"signed-in"`.
- **G16 Account recovery** (`home/HomeSettings.jsx`): a signed-in member is no longer offered a second sign-in, which switched
  accounts without the sign-out that clears the device. The control is simply absent in that state. The first version of this fix
  (`4c0bd2e`) also added a note and a Sign out button to G16; that is new UI on an approved screen with no tracker approval, so it was
  withdrawn in `4ce5749` (R3 below). Another account is reached the approved way, through My HOWDI > Sign out.

Journey fixtures (`tests/q012b-regression/run-journeys.mjs`, 390 and 1280 px): **201/201 passed**. They cover sign-up and the
four-digit code returning to the original screen, My HOWDI and persona (My roles, turning a role on), wrong password, logout, A→B,
start-up and mid-session expiry, the bearer token on every authenticated request, A→B isolation of destinations and data, and the
six-pillar dock. Unit tests:
`tests/zen-session-ended.test.mjs` 18/18. Regressions unchanged: R1 harness 11/11, return harness 24/24, default Zen route 61/61,
Connect stale 7/7, Node suites pass. The three `src/globalSearchK5B*` suites fail identically on the untouched baseline
(pre-existing). The legacy-Home browser suites (`howdi-auth`, `howdi-myhowdi`) wait for the legacy Home that the default Zen
route no longer shows; this is also pre-existing.

The R1 harness gains `SHAPE=server` (accounts without `id`, as sign-in responses send them). Under it R1 is 8/11: ZenHost's
boundary keys on `user.id`, which the server never sends.

Open, recorded as KNOWN in the fixtures (they do not change the exit code; any new failure does):
- **Q012B-D2** (App.jsx, protected): a sign-in abandoned by navigating away keeps its destination.
- **Q012B-D3** (Q-005 D1 `404b5b9`, held): the address cache and the device-wide Zen Shop bag survive sign-out, so B sees A's bag.

Exact-file release requests with patches and scratch-worktree proof (all three applied: 201/201, 9 known → fixed, R1 server
shape 11/11): `docs/handoffs/Q012B-R2-EXACT-FILE-RELEASE-REQUESTS-20261110.md`.

## R3 · both lineages measured, and the beta-lineage port (10 Nov 2026)

Commits: `4ce5749` (G16 reduced to the security fix), `2ff0b96` (one journey runner for both sign-in lineages, plus J12 guest bag →
Checkout → sign-in → back on the bag, and J13 first-run answers not handed to the next account), `58836f2` · `bddc5b3` · `3d88de4` ·
`2f6e5e2` · `7b04dc0` · `a2291d4` (harness corrections), `8dd11f7` · `c6a70fa` · `a1a0bd1` (the handoff record).

The journeys existed only for this branch's older single-card sign-in. The approved Auth & Onboarding V2 is on the beta candidate
lineage, which carries none of the Q-012-B behaviours, so the runner now drives either sign-in through one adapter and measures
whichever build it is given. Results at 390 and 1280 px: this branch **211/211** (7 known defects open), beta candidate `72bda7f`
**186/224**, beta candidate with the port applied in a local scratch worktree **224/224**.

Full record, the port's files and the decisions the founder owns:
`docs/handoffs/Q012B-LINEAGE-GAP-AND-BETA-PORT-20261110.md`.
