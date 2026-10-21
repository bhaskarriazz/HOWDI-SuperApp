# Batch 6 — Customer-to-Admin bridge

Local only. No push, merge or deploy. Prices, payment collection and paid promotion stay disabled; SmartView enforcement stays off.

Module: `backend/customer-bridge.cjs`, dispatched after the Spark gateway. Identity is the bearer customer session only (revoked, expired or suspended accounts get 401); user, organization, owner, status and price fields in a body are ignored. Another user's code is indistinguishable from a missing one (404).

## Boost requests
| Route | Purpose |
|---|---|
| `GET /api/v8/boost/eligibility` | which types the account can boost (real ownership checks), limits, payments unavailable |
| `POST /api/v8/boost/requests` | `{type: Post|Profile|Vibe|Store, name, headline?, sub?, target?, declares?[]}` |
| `GET /api/v8/boost/requests[/BST-n]` | own requests with customer-safe status and timeline |
| `POST /api/v8/boost/requests/BST-n/resubmit` | only after Admin asked for changes; returns to the Admin queue |

Ownership: Post = own `howdi_community_posts` row; Profile = own Connect profile; Vibe = own published public Vibe; Store = own active seller profile (via `identity_uuid`). Links in copy are refused. Flags come from what the user declares plus server detection (claims, health, finance, minors, adult wording), so the Admin queue's flag counts are genuine. Limits: 3 open (pending/changes) requests, 10 per day (IST), one active request per target (DB unique index), burst limiter (`HOWDI_CUSTOMER_WRITES_PER_MIN`, default 12).

Status returned to the submitter: In review, Approved, Changes needed, Not approved, Paused, Stopped. Reviewer messages are shown only for "changes requested" and "rejected"; staff identities and internal approval reasons are never exposed. Approved always carries `promotion_active:false`, `price:null` and a plain note that nothing runs or is charged.

## SmartView reports
`POST/GET /api/v8/smartview/reports[/RPT-n]`. Only the domain is stored (paths and query strings, which can carry tokens, are dropped). Refused: invalid or non-http(s) URLs, private/localhost addresses, official HOWDI domains. Already-blocked sites are acknowledged without a new queue item. One open report per user per site, 5 per day, 20 open at once. Responses carry `enforcement:false`; a report alone never changes the block list.

## Plan discovery
`GET /api/v8/subscriptions/plans` (signed-in, read-only): plans, features, matrix as included / not_included / always_included. Only Free shows a price; other plans are `not_announced`. Learn & Earn is always included. Unapproved proposals are never visible; applied changes show. No subscribers, invoices, checkout or entitlement activation.

## Visuals
No customer-facing screens were built: none of these has an approved visual yet. Frontend work is pending approval.

Tests: `backend/tests/customer-bridge-pg` — customer submission → Admin review → customer status, authorization denials, duplicates, revoked/expired/suspended sessions, cross-user isolation.
