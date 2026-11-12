# Q-004 internal Move preview workflow

This additive backend is limited to a non-production `*_preview` database, `HOWDI_RIDES_PREVIEW=1`, the existing preview-sandbox gate, and `MONEY_DISABLED=true`. Every quote/request requires `synthetic_preview:true`. Responses explicitly declare `live_dispatch:false` and `financial_operations:false`. Existing Auto/Cab pilot gates are not changed.

## Routes

All routes require the existing authenticated active account. Quotes and requests additionally require its public username; identity is derived from the session, never body user IDs.

| Route | Behavior |
| --- | --- |
| `GET /api/v8/move/capabilities` | Truthful synthetic workflow metadata; medical unavailable with 108 fallback |
| `POST /api/v8/move/quotes` | Validated `ride`, `parcel`, `goods`, `crops`, or `machinery` synthetic quote; ten-minute expiry |
| `POST /api/v8/move/requests` | Own quote to internal request; retry-safe request key and single-use quote |
| `GET /api/v8/move/requests` | Caller's customer/provider requests only |
| `GET /api/v8/move/requests/:code` | Customer or assigned approved-session participant; otherwise uniform 404 |
| `GET /api/v8/move/provider/requests` | Approved synthetic provider queue; pickup/destination hidden before assignment; blocks honored |
| `POST /api/v8/move/requests/:code/accept` | DBA-approved synthetic provider with matching category only; no self-assignment or blocked pairing |
| `POST .../start`, `.../complete` | Assigned approved provider only; ordered lifecycle; scheduled starts refused before due time |
| `POST .../cancel` | Customer or assigned provider while requested/assigned only |
| `POST /api/v8/transport/medical/transfer` | Always refuses dispatch; explicitly directs emergencies to 108 |

Contract aliases `POST /api/v8/deliveries/{quote,bookings}` and `POST /api/v8/transport/{goods,crops,machinery}/{quote,bookings}` reuse exactly the same handlers. Metro data remains illustrative frontend data, not a live transit feed or ticketing integration.

Quotes accept distinct `pickup`/`destination` text, `mode`, optional `scheduled_at`, and category-specific validation. Scheduling is exactly 30 minutes to 7 days. Parcel weight is limited to 10 kg, goods helpers to 0–2, positive crop units/quantities are validated, cold-chain requests refused, and machinery weight capped at 30,000 kg. Category estimates are explicitly synthetic fixed amounts; no charge, cash settlement, HPay, dispatch notification, SMS/OTP, GPS or external service is invoked.

Parcel requests mint independent cryptographically random pickup and delivery PINs. Only the customer sees them in an active request. Providers must enter the pickup PIN to start and delivery PIN to complete; provider-visible quote data never contains either PIN.

## Schema and operator procedure

`scripts/provision-move-preview.cjs` uses the approved local DBA connection from the `Q004_DSN` environment, checks the exact preview DBA role and restricted runtime attributes, takes a complete schema-only `pg_dump` backup with credentials supplied only through child environment variables, then executes `move-preview-workflow.sql`. It never initializes a database/cluster, resets data, changes existing tables, executes migration 0036 or runs DDL at application startup.

Added tables are `howdi_move_preview_providers`, `howdi_move_preview_quotes`, `howdi_move_preview_requests`, and `howdi_move_preview_events`, all owned by `howdi_b0_dba`. Runtime gets SELECT on the provider registry; SELECT/INSERT on quotes/events; SELECT/INSERT plus UPDATE only of `provider_id`, `state`, `updated_at` on requests. No DELETE, DDL or provider-approval grants. The existing preview owner must approve a synthetic provider's category array; no HTTP route can grant itself provider rights.

Provisioned on 12 November 2026 after backup `before-move-2026-11-12T04-01-29-770Z.sql`. Backup is outside source under the workspace `work/move-workflow-backup` directory. No existing application data was changed by schema provisioning.

## Tests and limits

`node --test backend/tests/move-preview-workflow.test.cjs` validates category rules, strict scheduling boundaries, medical/payment refusals and state-machine authority.

`move-preview-workflow-pg.test.cjs` requires `Q004_DSN` (DBA fixtures) and `Q004_RUNTIME_DSN` (actual restricted runtime). It registers real synthetic accounts through the existing local backend, uses those app-issued session hashes for authenticated HTTP module tests, approves only the synthetic test provider through the DBA connection, and verifies customer isolation, private pre-assignment queue data, role permissions, parcel PINs, idempotency, all five category lifecycles, scheduling, blocks, medical fallback and session revocation. Provider approval is revoked and sessions logged out afterward. Synthetic records remain explicitly named test fixtures; no real booking/dispatch/payment occurs.

These are internal software workflows, not operational service availability. Real operators, permits, clinical eligibility, insurance, dispatch/geolocation, live Metro data and financial activation remain external/operational gates. Medical dispatch is not simulated as successful. Hosted browser acceptance and independent integration verification are separate release gates.
