# W28-05 — Vendor applicant UX handoff

**Branch:** `cw2/w28-05-vendor-onboarding-20261128`

**Base:** `74379b395a66552397b0954a98202c59a7d21494`

**Final integration owner:** Gemini Antigravity

## Source and implementation status

The four-step Seller application already existed in `apps/customer/src/v8/zen/roles/ZenBizA.jsx` (BZ01). It already used the authenticated draft and submit routes, saved the location/business details between steps, resumed the saved step, showed the server-confirmed submitted reference, and prevented a server-reported pending application from being submitted again.

The source-backed gap fixed here was failure and session handling. Before this patch, a failed draft GET was silently ignored and the form continued as though no draft existed. Role-status errors also left a duplicate-capable submit path visible. A late draft response was not fenced at this screen against the current account/session.

BZ01 now:

- Holds the editor until both current role status and the saved vendor draft have loaded.
- Shows a retryable error and keeps the editor unavailable if the draft cannot be loaded; no save or submission is sent from that state.
- Requires a valid role-status response before presenting the application form. A missing/malformed roles array fails closed.
- Checks the current account/session through the existing `sessionRequests` adapter and remounts the form on an identity/session-scope change. A late response from a prior session cannot populate the current form.
- Keeps the existing 4-step API payload, pending/rejected handling, application confirmation, route, artwork, colors and shell unchanged.

## Existing contracts used

| Method / route | Use | Current server behavior |
| --- | --- | --- |
| `GET /api/my-howdi/roles` | Confirm whether a vendor role is already pending, rejected or active | Authenticated response includes normalized status, reason, dates, onboarding state and next route. Some underlying application states are flattened to `PENDING`; vendor app reference is not included here. |
| `GET /api/vendor/me` | Detect an existing seller workspace | Existing vendor profile read. BZ01 only routes into Business OS when the existing role response is active. |
| `GET /api/onboarding/vendor/draft` | Restore the signed-in owner’s draft | Returns only the caller’s vendor draft (default empty vendor draft when none exists). |
| `PUT /api/onboarding/vendor/draft` | Save the existing progressive draft after each completed step | Server allowlists the saved fields and scopes the row to the authenticated user. |
| `POST /api/onboarding/vendor/submit` | Submit after the applicant confirms the review step | Returns a server-issued public application code and status. The UI displays the code only from that response. |

No new route, payload field, backend service, schema or local private-data store was introduced.

## Evidence and verification

- Mounted React test: **12/12 passed**, synthetic API interception only. It covers Account A → B with a delayed old draft, draft load failure and retry, pending duplicate-submit suppression, malformed role-status fail-closed behavior, draft-save route/body, and responsive overflow at 390, 768, 1280 and 1440px.
- Customer production build: **passed**, 462 modules. Existing large-chunk warning remains.
- Full-page BZ01 screenshots: `evidence/w28-05/vendor-application-{390,768,1280,1440}.png`.
- Test receipt and SHA-256 manifest: `evidence/w28-05/results.json`, `evidence/w28-05/SHA256SUMS`.
- These are synthetic UI checks. No live authenticated seller account or PostgreSQL acceptance is claimed.

## Remaining service and integration limits

- Authenticated end-to-end draft persistence, submission, application review and approved storefront entry still require Antigravity’s integrated runtime and an authorized test account.
- The role-status endpoint does not expose a public application reference, nor distinguish all review sub-states. The submitted acknowledgement does provide the application code. Do not invent an application reference or expose a database ID.
- Seller storefront activation remains dependent on the existing backend role grant and verified active vendor profile. No client-side activation is added.
- The existing payout step is explicitly a preview and remains gated. No payout or financial action is activated.

## Antigravity integration

Apply only the `ZenBizA.jsx` component change and the focused browser test/evidence. Keep the existing Shop/role route and shared shell intact. Verify the four existing vendor endpoints with an approved authenticated disposable account, including draft save/reload, rejected correction, pending duplicate guard, and server-confirmed active-workspace entry.
