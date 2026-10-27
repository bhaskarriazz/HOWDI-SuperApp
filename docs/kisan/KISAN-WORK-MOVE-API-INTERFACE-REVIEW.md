# Kisan Work / Move API Interface Review

**Status:** Interface review only. No API, migration, schema, UI, or operational route was added.

**Authority:** FD-A1 assigns agricultural machinery hiring and field services to Work, and transport to Move. FD-A2 names K03 as the visual foundation; this backend review does not change or reinterpret those visuals.

## Existing Work interfaces that can be reused

| Operation | Existing route | Current contract / boundary |
|---|---|---|
| Worker application | `POST /api/onboarding/worker/submit` | Existing signed-in applicant flow; server derives the applicant from the session. See `backend/server.js` worker application route and `docs/STAGE3_PROGRESSIVE_ONBOARDING_PLAN.md`. |
| Work services | `GET /api/works/services` | Existing service catalogue. No agriculture-specific machinery, hourly/daily price, or field-service category was added in this batch. |
| Worker discovery | `GET /api/works/workers` | Existing Worker discovery contract. No farm-operator capability or machinery-owner representation was inferred. |
| Customer booking | `POST /api/works/bookings` | Existing request fields: `workerId`, `serviceName`, customer contact fields, `city`, `pincode`, `addressLine`, `scheduleDate`, `scheduleTime`, `problem`, and `urgency`. It does not define agriculture equipment, owner/operator authority, acreage, task units, or hourly/daily pricing. |

Existing Worker Portal onboarding, offer, booking lifecycle and response-privacy tests passed against real PostgreSQL in the current disposable test environment. This verifies the existing generic Work routes; it does not establish an agriculture-specific contract.

## Existing Move interface and boundary

`backend/rides-v8.cjs` exposes the preview-gated passenger routes `GET /api/v8/rides/config`, `POST /api/v8/rides/quote`, `POST /api/v8/rides/bookings`, and driver application/lifecycle routes. Its accepted vehicle classes are Auto and Cab, and the server keeps the production gate closed. The route contract models passenger pickup/destination, not crop or goods transport. It must not be reused for freight by changing request meaning or adding implied vehicle classes.

## Review interface for an agriculture adapter

The next reviewed adapter should call the existing Work interfaces for worker discovery and generic field-service bookings, preserving their authentication, ownership checks, status lifecycle, audit and privacy rules. The adapter must wait for explicit contracts before it can submit agriculture-specific data or represent machinery inventory. It must not add routes or fields by guessing.

Move transport should be treated as a separate future contract review. Until an approved Move goods-transport contract exists, this interface has no freight route, payload, state machine, or schema to call.

## Unresolved contract inputs before implementation

- Whether farm labour is represented by existing Work service/skill values or requires an approved extension.
- How machinery owner and operator identity, availability, authorization, and verification are represented.
- Which booking units are supported (hour, day, task), who sets prices, and how quote changes are handled.
- What agricultural service-area and equipment eligibility rules apply.
- For Move, which freight categories, vehicle classes, goods data, route/consignment states, and safety checks are approved.

Until those contracts are approved, no agriculture-specific schema or endpoint is authorized by this interface review.
