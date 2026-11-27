# W28-07 Move driver application handoff

**Branch:** `cw2/w28-07-rider-application-20261128`  
**Base:** `74379b395a66552397b0954a98202c59a7d21494` (`cw2/w28-03-04-role-queues-20261128`)  
**Final commit:** the branch HEAD contains the focused Move session correction, fixture, evidence and this handoff; the full SHA is in the delivery receipt.

## Existing implementation retained

The native Move module already mounts M09 (Become a Move partner) and M10 (Driver desk). M09 supports Auto and Cab applications, vehicle details, six required verification-document categories, saved status and staff reason, retry/error states, and submission. The screen only routes to M10 when the server reports the application as approved. M10 and `driverAvailability` continue to rely on server-provided eligibility before allowing availability changes.

## Change in this packet

- M09's open vehicle-details sheet, selected class and unsaved values now remount at account/session boundaries.
- MoveProvider tags ride/application data to the session that fetched it and returns a loading state immediately when the boundary changes. An earlier account's ride or driver-application data is not exposed during the render before refresh completes.
- Existing M09 screens, endpoint paths, payloads, layout, vehicle classes, approval policy and shell navigation are unchanged.

## Existing API contracts used

- `GET /api/v8/rides/config` and `GET /api/v8/rides` load the configured zone and signed-in user's applications.
- `PUT /api/v8/rides/application` saves the Auto/Cab vehicle draft.
- `POST /api/v8/rides/applications/:code/document` saves one of the six allowed verification documents.
- `POST /api/v8/rides/applications/:code/submit` submits a complete application for staff review.
- `POST /api/v8/rides/applications/:code/availability` remains server-gated and is available to the UI only when backend state permits it.
- M10 driver desk is entered only after `state === approved`; eligibility checks remain server authoritative.

No backend source, schema, route, authorization policy, shell, shared dock, or global styling was changed.

## Verification

- Customer production build: passed, 462 modules; existing large-chunk warning remains.
- Mounted M09/M10 React fixture: 19 passed, 0 failed. It exercised account A→B with a delayed A response and an open unsaved vehicle form; draft edit; server error and retry; new draft creation; missing-document rejection; document addition; submission to Pending; submitted-state denial of desk access; and approved-only desk entry. Overflow checks passed at 390, 768, 1280 and 1440px in Light and Dark.
- Existing targeted Move tests passed: M09 required-document coverage, Move Rider handle preservation, ambulance no-simulated-dispatch checks, and ten Move session-boundary cases.
- Browser and build data are synthetic/local evidence. No authenticated runtime, live rides API, PostgreSQL or driver verification acceptance was performed.

## Integrator notes

No new route or prop changes are required. Antigravity can apply the focused changes in `PartnerScreens.jsx` and `moveCore.jsx` without touching the global host or dock. Confirm the running integration candidate's session-boundary callbacks and verify M09/M10 against authenticated test identities; do not use synthetic uploads or claim a live application was accepted.
