# Batch 7 — Customer experience integration & status accuracy

Baseline `b27e9cd`. No push, merge or deployment. No payments, billing, subscription activation or paid promotion activation.

## Priority 1 — status accuracy (Admin)
Approved Boost requests are labelled **Approved — Not Active** in Campaigns, the Dashboard card and the stats row. A hint states that no campaign is running because paid promotion activation does not exist yet. The approved Admin layout and classes are unchanged. The counts key `live` is now `approved`. The customer app never shows Live/Running for a boost.

## Priority 2/3 — customer components, wired only into existing approved Zen screens
No new screens and no new navigation. Shared code: `apps/customer/src/v8/zen/spark/bridge/` (`bridgeClient.mjs` pure API client + error mapping; `BridgeParts.jsx` reusable states and components).
- Boost B01–B08 (incl. Withdraw request on B06): real submit (B05), status and resubmit (B06), list with In review / Approved / Finished (B07). Audience, goal and duration are stored as reviewer-visible preferences (religion, caste, health and politics targeting refused). Price and payment stay "to be announced". Old sample content removed.
- HOWDI+ P02: read-only plan and feature comparison.
- SmartView SV09: "Report this link" sheet (domain only is sent) with report history.

## Priority 4 — evidence
- `customer-ui-pg` (real server + DB + built app, 390/768/1280): 115 passed, 0 failed. Covers signed out, empty, submit, duplicate, Admin request-changes then resend, Admin approve then "Approved — Not Active", denied (store without seller), revoked session, network failure, report, duplicate report, Admin block then "Blocked", plans, no horizontal scroll, no page errors.
- `customer-bridge-pg` 88/0, `adm-services-pg` 112/0, `admin-ui-pg` 72/0, `zen-bridge-client` node tests 7/0.

## Caveats
Store boosts need a seller profile (shop is under S3 closure). B03 budget is preview-only. Customer Pause/Stop was removed (no API). The plans API requires a signed-in session. No screen is marked founder-approved.
