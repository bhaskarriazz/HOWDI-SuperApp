# W28-06 Worker application handoff

**Branch:** `cw2/w28-06-worker-application-20261128`  
**Base:** `74379b395a66552397b0954a98202c59a7d21494` (`cw2/w28-03-04-role-queues-20261128`)  
**Final commit:** the branch HEAD contains the source correction, fixture, evidence and this handoff; the full SHA is in the delivery receipt.

## Change

The existing W09 worker application now keys its transient form subtree to the signed-in account and session boundary. It routes requests through the existing `sessionRequests` adapter. A delayed response from an invalidated session cannot restore the previous account's application into the mounted form. If a user object is present but the session is no longer valid, W09 hides application data and offers the existing reauthentication callback.

The component contract, endpoint paths, request payloads, UI, application steps, and server approval rules are unchanged. W09 remains registered in the existing Work module; no shell, routing, navigation, or backend file changed.

## Existing API behavior retained

- `GET /api/v8/works/application` loads the current authenticated worker application and options.
- `PUT /api/v8/works/application` saves the existing progressive draft fields.
- `POST /api/v8/works/application/document` uploads the existing document payload.
- `POST /api/v8/works/application/submit` requests review; the screen remains locked in a pending state until the server reports approval.
- Worker desk access is still gated by the server-reported approved/already-worker state.

The browser fixture uses synthetic responses only. It does not establish live authenticated or PostgreSQL acceptance.

## Verification

- Customer production build: passed (462 modules; existing large-chunk warning remains).
- Focused mounted W09 browser fixture: 13 passed, 0 failed. It covers account A → B with a delayed A response, current-account writes, session expiry and reauthentication, load failure/retry, submitted/pending behavior, no uncaught browser errors, and horizontal overflow at 390, 768, 1280 and 1440 pixels in Light and Dark.
- Screenshots are component-level React captures from the synthetic fixture, not the complete application shell or a hosted build.
- The existing `zen-work.browser.mjs` integration run did not reach W09: its shared-shell startup timed out waiting for the HOWDI dock, which was present but hidden. This is recorded as an integration blocker, not attributed to this scoped W09 change.
- No live authenticated account, backend, or database acceptance was run.

## Integrator notes

No route or prop changes are required. Antigravity can integrate the isolated commit into the current candidate by applying this focused source change and adding the regression fixture/evidence if desired. Keep the shared shell and backend ownership unchanged. After the host is available, rerun W09 through the real authenticated ZenHost context, including session replacement and a server-confirmed application status transition.
