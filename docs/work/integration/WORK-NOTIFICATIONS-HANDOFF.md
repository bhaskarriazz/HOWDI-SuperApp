# Work — `v8works` notification kind (for Claude Main)

Nothing shared was edited in PR #42. The change below is **already written and tested in the lineage** (`67cecea`); it is supplied as `v8works-notifications.reference.patch`.
Measured on the PR #3 line: `git apply --check` is clean; after applying, `tests/zen-works-notices.test.mjs` passes **3/3** and the Work harness still builds. I reverted it afterwards.

## Source
`GET /api/v8/works/notifications` (session-only, own rows, newest first, max 50) returns
`{ notifications: [{ kind, title, message, at, unread, booking: "BKG-XXXXXXXXXXXX", as: "worker"|"customer" }] }`
(kind is the lower-cased server kind: `works_job_offer`, `works_accepted`, `works_confirmed`, `works_declined`, `works_expired`, `works_cancelled`, `works_en_route`, `works_arrived`, `works_started`, `works_completed`, `works_review`, `works_issue`, `works_message`, `works_pin_locked`, `works_reschedule`, `works_rescheduled`, `works_reschedule_declined`, plus money kinds `works_earning`, `works_hold`, `works_paid`, `works_payout`, `works_refund`; the list is filtered to `WORKS_*` only). No numeric ids; the booking code is the only key.
`POST /api/v8/works/notifications/read` with `{ booking: "BKG-…" }` marks one booking's notices read, `{ all: true }` marks all. Both need the lineage `works-v8.cjs` (see the backend handoff).

## Required behaviour
1. `components/howdiNotifications.js` → `normalizeAll({ general, orders, works, connect, v8works = [] })`. For each `v8works` item:
   - drop it unless `booking` matches `/^BKG-[0-9A-F]{12}$/` and `title` is non-empty;
   - `key: "v8w:<kind>:<booking>"`, `source: "v8works"`, `sourceId: booking`, `category: "works"`, `canMarkOne: true`;
   - `target.zen = { area: "work", screen: as === "worker" ? "W11" : "W04", params: { code: booking } }` (so a tap opens the exact job card / booking);
   - the booking code is never rendered in `title` or `message`.
2. `v8/zen/home/HomeMain.jsx` (G04): add `ctx.api("/api/v8/works/notifications")` as the 5th source (a failure of this source alone must not turn on the "partial" banner); on open, mark with `POST …/read {booking}`; "Mark all read" also posts `{ all: true }`; if `target.zen` exists, open it with `ctx.openZen(area, screen, params)`.
3. The shell must provide `ctx.openZen(area, screen, params)` and the Work module must accept `entry`/`entryParams` (`{ code }`), which `ZenModule` already does via `ctx.entry` / `ctx.entryParams`. The PR #42 harness exercises exactly that (`?entry=W04&code=BKG-…`).

## Behaviour already covered end to end in PR #42 (without the notification list)
Opening W04 / W11 with a booking code shows: reschedule pending card (worker: Accept new time / Decline; customer: waiting note), declined and expired states, dispute state. Screenshots in `docs/work/evidence/journeys/`.

## Not covered
The G04 list itself (needs the patch above and the shell), push delivery, and unread badges on the dock.
