# Zen V2 — Activity & receipts, timeline, legal documents (helper a2-activity)

Module: `backend/zen-activity-v8.cjs` · wiring: one block in `backend/server.js` right after the V8 customer preview gate (`/api/v8/(activity|legal)` only).
READ-ONLY: no table is created, no row is written. The module reads records other features already wrote, for the signed-in person only.
Tests: `node --test backend/tests/zen-activity.test.cjs` (11 unit tests, no DB) · `ZEN_ACTIVITY_PG_URL=… node backend/tests/zen-activity-pg/run.cjs` (142 checks on the real server + disposable PG16).

Common rules
- Identity: Bearer session only (`user_sessions` → `users`). No query/body field names a person; `user_id`, `userId`, headers etc. are ignored.
- Another person's record answers `404 NOT_FOUND`, byte-identical to a record that does not exist.
- Only GET. Other methods → `405 METHOD_NOT_ALLOWED` (`Allow: GET`). Signed out → `401 SIGN_IN_REQUIRED`. All answers `Cache-Control: no-store`.
- Internal ids never leave the server: order `id` (uuid, the public Shop order id used by `/api/orders/me`), `BKG-…`/`HR-…`/`CRS-…` public codes, order numbers, transaction codes and `@handles` only. No emails, phones, street addresses (a receipt shows city/state only).
- Sources: `orders/order_items(+order_shipments, payment_transactions, payment_refunds)`, `howdi_v8_works_bookings` (Works V8 preview), `howdi_rides` (Move preview), `learning_course_purchases`, `howdi_v8_learn_payments`, `user_course_enrollments`, `user_roles`, `user_security_events` (LOGIN_SUCCESS). A source whose table does not exist in the deployment is reported as `"not_enabled"`; a source that fails is `"error"` and the answer is `partial:true` (200). If every enabled source fails → `503 SOURCES_UNAVAILABLE`. Nothing is ever invented.
- Errors: `{ status:"error", code, message }`.

## GET /api/v8/activity/receipts?filter=&limit=&cursor=
One row per money/booking record of the signed-in person, newest first.
- `filter`: `all` (default) | `orders` | `bookings` | `rides` | `payments` | `learning`. `payments` = only rows where money moved (paid/refunded/held/failed). Unknown → `400 BAD_FILTER`.
- `limit`: whole number, default 20, clamped to 1..50; non-numeric → `400 BAD_LIMIT`.
- `cursor`: opaque value from `next_cursor`; anything else → `400 BAD_CURSOR`.
- Response `{ status:"success", filter, items:[Item], next_cursor:string|null, sources:{orders,bookings,rides,learning,learning_hpay: "ok"|"not_enabled"|"error"}, partial:boolean, statement:{available:false, reason} }`
- Item: `{ key, kind:"order"|"booking"|"ride"|"course", pillar:"Shop"|"Work"|"Move"|"Learn", title, sub, at(ISO), amount(₹ number|null), currency, state, state_label, done, money:"paid"|"refunded"|"held"|"failed"|"pending"|"cod"|"offline"|"none", money_label, receipt:boolean, sandbox:boolean (HPay test money), ref }`
- `ref` (where the record lives): `{kind:"order", id}` → Shop SH06 `{orderId}`; `{kind:"booking", code, state}` → Work W04/W06/W07 `{code}`; `{kind:"ride", code, state}` → Move M03–M06 `{code}`; `{kind:"course", code|null}` → Learn L04 `{code}`.
- `statement.available` is always `false` today (no statement/PDF generator exists); the screen shows the reason.
- State words (Shop): `orders.status` × `payment_status` × shipment statuses → placed / payment_pending / packed / on_the_way / out_for_delivery / delivered / cancelling / cancelled / refunded / payment_failed. Works: the state the next read of works-v8 would settle to (an unanswered request older than 30 min shows "Expired", a COMPLETED job older than 48 h "Completed") — display only, nothing is written. Move: fares stored in paise, shown in rupees.

## GET /api/v8/activity/receipts/:key
One receipt/record. `key` = an Item `key` (`ord.<uuid>`, `bkg.BKG-…`, `ride.HR-…`, `crs.<purchase_code>`, `lrn.<txn>`). Malformed, unknown or someone else's → `404 NOT_FOUND`.
- Response `{ status:"success", receipt: { …Item, number, lines:[{label, detail?, qty, amount}], totals:[{label, amount}], total, payment:{method, status, status_label, paid_at, reference, sandbox}, refunds:[{code, amount, status, at}], placed_at, delivered_at?, cancelled_at?, deliver_to? ("City, State"), route?:{from,to} (rides), starts_at? (bookings), download:{available:false, reason} } }`
- `download.available` is always `false`: no receipt file exists anywhere in HOWDI; the screen keeps "Download receipt" inactive with the reason.

## GET /api/v8/activity/timeline?limit=&cursor=&days=
Latest state of each of the person's own records (last `days`, default 90, clamped 1..365; non-numeric → `400 BAD_DAYS`), newest first, paged like receipts.
- Response `{ status:"success", items:[Entry], next_cursor, days, sources:{orders,refunds,bookings,rides,learning,roles,logins}, partial }`
- Entry: `{ key, kind:"order"|"refund"|"booking"|"ride"|"course"|"role"|"login", pillar, title (plain words from the record: "Out for delivery", "Refund in progress — ₹249", "Keep going — 40% done", "Learner role is active", "Signed in 3 times"), detail, at, tone:"live"|"action"|"done", action:"Track"|"Review"|"Open"|"Continue"|"View"|null, ref (as above; `{kind:"role", code}` → Home G07; login → null) }`
- Sign-ins are grouped per IST day; only `LOGIN_SUCCESS` events count. No civic/other entries exist because no such records exist.

## GET /api/v8/legal/documents  (public)
`{ status:"success", documents:[{slug, title, published:boolean, updated_at:"YYYY-MM-DD"|null}], grievance_officer:{name,email}|null }` for terms, privacy, refunds, payments, community, scams.
Documents are file-backed: `backend/legal/manifest.json` (`{ documents:[{slug, file, updated}], grievance_officer:{name,email} }`) plus plain-text/markdown files in `backend/legal/`. Nothing in that folder today → every document `published:false`, officer `null`. A placeholder officer name (TBD/TODO) or a bad email is treated as absent. Files outside the folder, empty files or files over 400 KB are ignored.

## GET /api/v8/legal/documents/:slug  (public)
`{ status:"success", document:{slug, title, published:true, updated_at, blocks:[{type:"h"|"p"|"li", text}]} }` — text only, never HTML. Unpublished → `404 NOT_PUBLISHED`; unknown slug → `404 NOT_FOUND`.

## Used but not owned here (legacy, unchanged)
`GET /api/support/tickets/me` (G23 open issues) · `GET /api/addresses/me`, `POST /api/addresses`, `PUT/DELETE /api/addresses/:id` (ADR1) · `GET /api/rewards/wallet/me` (RW01; note: this legacy GET inserts a zero wallet row on first call) · `GET /api/v8/org/spaces` (G24; 404/501/503 ORG_NOT_READY = "no organisations yet").
