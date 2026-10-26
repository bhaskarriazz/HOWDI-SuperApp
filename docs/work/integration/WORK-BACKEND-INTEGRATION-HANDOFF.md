# Work — backend integration handoff (for Codex Main)

PR #42 (Work frontend) calls only existing `/api/v8/works/*` routes. PR #3's backend (`5e14cbb`) predates several of them.
Nothing in this PR edits `backend/` or `server.js`. This file says exactly what has to land, and what was measured.

## 1. What is needed, proven by experiment

On a detached copy of `5e14cbb`, I overlaid **five files copied byte-for-byte from lineage `c98e318`** and changed nothing else (**`server.js` is not touched**; its Works wiring is identical in both trees: `worksV8Support` → `worksV8` → `worksV8Onboarding`, same gates).

| File (backend/) | Change vs `5e14cbb` | Lineage blob (c98e318) | Why the frontend needs it |
|---|---|---|---|
| `works-v8.cjs` | modified, +114 lines | `2275d062d32d` | reschedule request/accept/decline/cancel, reschedule policy, `GET /notifications`, `POST /notifications/read`, expiry/cancel settle inside every transition, fail-closed account check |
| `works-v8-policy.cjs` | **new** (26 lines) | `a3dc094a9959` | `resolvePolicy(env)`; required by `works-v8.cjs` line 205 |
| `works-v8-support.cjs` | modified, +12/−… | `0214de73ef81` | `howdi_v8_ledger` table + call to `ledger-v8-schema.cjs`; fail-closed account status |
| `ledger-v8-schema.cjs` | **new** (40 lines) | `2cebeeb4241d` | sandbox ledger; without it `GET /worker/me` answers **500** and the worker desk cannot open |
| `account-status.cjs` | **new** (74 lines) | `653d6bc52868` | `mayAct()` used by the two files above |

`works-v8-onboarding.cjs` is identical in both trees (no change).

Full patch: `works-backend-overlay.patch` (git-diff format against `5e14cbb`; **reference only, not applied by this PR**).

### Measured (same two browser suites, real server, disposable `_preview` database)
| Backend | work-live (50 checks) | work-live-journeys (94 checks) |
|---|---|---|
| `5e14cbb` unmodified | 11 pass / 2 fail — worker desk 500 | 1 pass / 2 fail — same cause |
| `5e14cbb` + the 5 files above | **50 / 0** | **94 / 0** |
| lineage `c98e318` | 50 / 0 | 94 / 0 |

Lineage backend tests that also pass on the overlay: `works-v8-policy.test.cjs` 7/7, `works-reschedule-pg` 70/70, `works-worker-me-pg` 19/19.
`works-reschedule-ui-pg` needs a built `DIST` + Playwright and was not run on the overlay.

### Lineage commits behind those files (oldest first)
`f4fbe1c` ledger table (worker/me 500) · `2d10fc2` ledger schema module · `21f8a44` ledger scoped to Works sandbox · `cc0b44a` reschedule requests · `493d221` expiry/cancel inside transitions · `8c61bef` configurable policy · `e040e70` policy resolver + tests · `b2f295e` worker reschedule card (server hunk: 1 line) · `67cecea` notices list/mark-read API · `a51131a` fail-closed account status (touches 146 files; **only** `account-status.cjs` and the two Works hunks are needed here).
Lineage backend tests to carry with them: `tests/works-v8-policy.test.cjs`, `works-reschedule-pg`, `works-reschedule-ui-pg`, `works-worker-me-pg`, `works-worker-hardening.test.cjs`, `works-worker-identity.test.cjs`.

## 2. Separate finding — `server.js` (legacy Works routes), a security gap on the PR #3 line
`works-privacy-pg` (lineage test) on `5e14cbb` + overlay: **80 pass / 11 fail**. On PR #3's `server.js`, an anonymous or unrelated signed-in user gets **200 with booking/tracking data** from the *legacy* `GET /api/works/bookings/:code` and `GET /api/works/track/:code`. Lineage `c98e318`: 91/0.
Fix commits (both touch `server.js` only, so **not mine to apply**): `d19885d` WORKS-PRIV-001 (owner / assigned worker only) and `851eb35` WORKS-PRIV-002 (sign-in to submit a booking; db-health admin only). Reference diff: `server-js-works-privacy.reference.patch` (`git apply --check` is clean on the PR #3 line).
This frontend does **not** call those legacy routes, so PR #42 is unaffected, but the routes are live on the same server.

## 3. Missing or weak backend contracts found while testing the remaining journeys (not invented, not worked around)
1. **Booking chat does not filter phone numbers.** `POST /bookings/{BKG}/messages` stores and returns "call me 9876543210" unchanged to the other side. The approved chat sheet says "Numbers stay hidden". Reschedule reasons already reject numbers (`PRIVATE_IN_PUBLIC`); messages need the same rule (or the copy needs a design decision). Observed in `work-live-journeys` (printed as `NOTE chat phone-number handling`).
2. **Worker sees no dispute state.** After a customer raises an issue the booking is `DISPUTED`; the worker job card (W11) has no approved disputed variant and shows "Waiting for the customer to share it · Enter customer's Job PIN" (buttons stay disabled, nothing can be started). The server does notify the worker (`WORKS_ISSUE`). Needs a design decision, then a note on W11.
3. **No hourly price.** Worker cards carry only a fixed `starting_price`; there is no per-hour field or `price=hourly` filter. The app already says "Hourly pricing isn't available yet".
4. **No endpoint for sending quotes, job photos, workplace/employee data, or payouts that move money.** Quote, photo and Workplace (WP01) stay labelled Preview; payout button stays disabled (HPay is off).
5. **Admin decision on worker applications** lives in `/api/admin/v8/works/applications/*` (Admin-owned). The frontend stops at "Submitted · with HOWDI"; approval was not driven.
6. **Teach / teacher application** use `/api/v8/learn/teach*` and `/api/v8/roles/teacher/application`, which are served only when `HOWDI_V8_CUSTOMER_PREVIEW=1` (plus the usual preview gates). TA01 and T01 (non-teacher) were verified live with that flag. T01–T04 for an approved teacher with courses/batches need seeded Learn data and were not driven.

Gates this PR does not close: B5 identifier compatibility, G1/G2 freshness and revocation, sharingGrants limits, backend event-schema parity, CW2 final security acceptance.
