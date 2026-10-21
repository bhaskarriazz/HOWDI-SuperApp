# Admin Batch 5 — Boost, Campaigns, Subscriptions, SmartView, sole-Founder recovery

Local only. No push, merge or deploy. Nothing here moves money.

## Services (`backend/admin-services.cjs`)
All routes are staff-session only (a shared-login session gets `SHARED_IDENTITY_NOT_AUTHORISED`) and are classified in `admin-route-policy.cjs`, so they pass the central fail-closed gate. Platform-scope permissions are required; org-scoped roles are refused.

| Area | Routes | Permissions |
|---|---|---|
| Boost approvals | `GET /api/admin/boosts`, `GET/…/BST-n`, `…/events`, `POST …/decide` | `boost.read`, `boost.review` |
| Campaign lifecycle | `GET /api/admin/boosts?view=campaigns`, `POST …/BST-n/state` (pause/resume/stop) | `boost.manage` |
| Subscriptions | `GET /api/admin/subscriptions`, `POST …/changes`, `POST …/changes/:id/apply` | `subscriptions.read`, `subscriptions.change.initiate`; approval by `subscriptions.change.approve` |
| SmartView | `GET /api/admin/smartview`, `POST …/test`, block list, rules, download policy, report resolve, prompt review | `safety.read`, `safety.manage` |

Rules: flagged requests need a recorded reason to approve; pause and stop need a reason; stop returns `refund: MONEY_DISABLED`. No prices or budgets are stored (`[PRICE TBD]`). Entitlement changes are maker/checker through the existing approvals: the maker cannot approve, an approval is valid for 24h, the payload hash must be intact, and stale or double application is refused. Learn & Earn stays locked. The URL tester is read-only and stores nothing. Actors are recorded as `staff:STF-…#session`; client-supplied actors are ignored.

## Sole-Founder recovery (`backend/scripts/founder-recovery.cjs`)
For the one case the normal manager reset cannot cover: the only active Founder has lost their authenticator.
- Operator-run CLI with database access (`request`, `execute`, `status`). There is no API route to request or execute, so no web login can trigger it.
- Eligible only when the target is a Founder and no other Founder is active.
- 24h time lock. Active Founders can see and cancel requests via `GET /api/admin/staff/recovery-requests` and `POST …/:id/cancel`.
- Void if the Founder signs in during the lock (`TARGET_ACTIVE`).
- `mfa_reset` wipes the authenticator, recovery codes and sessions; the password is untouched and no session is issued. `reissue_invite` clears the password and prints one 24h activation token (stored only as a hash). Either way the Founder must re-enrol MFA before any session exists. No shared-login or MFA bypass.
- Every step is audited as `operator:<name>`.

Threat model: an attacker needs database/operator access plus 24h of Founder inactivity, and a live Founder or the real owner signing in voids the request.

## Known gaps
- No customer-side producers exist yet for boost requests, SmartView reports or subscribers, so those queues are empty until fed.
- Disputes decisions, refunds, HPay, payouts and settlements remain disabled.
- SmartView rules are recorded and used by the tester; enforcement waits for SmartView going live.

Tests: `backend/tests/adm-services-pg` (112), plus `admin-ui-pg` browser flows.
