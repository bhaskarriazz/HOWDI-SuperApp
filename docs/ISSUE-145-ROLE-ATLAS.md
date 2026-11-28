# HOWDI Issue #145 — All-Role After-Login Experience Studio

## Scope and evidence boundary

This isolated Founder review entry mounts existing React Zen screens with a fictional account and a strict read-only fixture adapter. It does not authenticate, grant, impersonate or persist a role. No API `fetch` is used by the adapter; only allowlisted GET fixtures are returned. All writes fail locally before dispatch. The Journey Lab is React component state and disappears on refresh.

Evidence grades used by the Studio:

- **SOURCE** — current branch contains the component/contract; source review only.
- **SYNTHETIC-MOUNTED** — that source component is shown with fictional, read-only DTOs or explicit unavailable states.
- **AUTHENTICATED DISPOSABLE PG** — not performed in this workstream.
- **HOSTED VERIFIED** — not performed.
- **FOUNDER APPROVED** — pending Founder review of the demo.
- **RELEASE ACCEPTED** — not granted.

## Verified source baseline

- Isolated branch: `cw2/all-role-after-login-studio-20261128`
- Source base: `integration/q011-customer-monetization` at `5919017c358358fe5d5b4d75299c09b2b89c1d53`.
- That base contains `integration/c28-backend-reconciliation-20261128` at `8cdd3461c481deaeb99004783c608bfb4f094b77` and release candidate `f30b81a3527710acd1ffe87b1c9a9850345ad1cd`.
- The later Issue #144 School source branch `cw2/khammam-school-desktop-144-20261128` at `0d025ce58f9671d89882e1a47aa67f93989c06ee` is an independent branch and is not an ancestor of this base. The Studio mounts the School screens present at the base only; it does not claim the later School branch is integrated.
- Canonical persona inventory reviewed from `backend/onboarding-personas.cjs` and `backend/identity-core.cjs`. A persona does not itself grant an operational permission. Organization roles and protected staff RBAC are server-issued and never created in the Studio.
- Existing global nav is reused from `apps/customer/src/v8/founder-flow/FounderDesktopShell.jsx`: Connect, Shop, Spark, Move, Work, Learn; Spark remains third/center; Home opens through the HOWDI logo. The nav implementation was not edited.

## Role and dashboard crosswalk

| Catalogue entry | Identity / authorization class | Existing source screen | Mounted here | Actual gate / limitation |
|---|---|---|---|---|
| Personal customer | `PERSONAL` account persona; customer base | `G01` Home | Synthetic empty Home sections | Existing customer session required outside demo |
| Vendor / merchant | `SELLER` persona | `BZ02` Business OS | Yes, pending-verification fixture | Vendor approval and active record are server-controlled |
| Grocery store operator | `SELLER` + store vertical, not a new persona | `GRO002` | Yes, source screen shows unavailable state | Approved organization membership; no grocery records fabricated |
| Pharmacy operator | `SELLER` / organization membership | `MED001` | Yes, source gate | Regulated prescribing/dispensing and patient records blocked |
| Car showroom | Business vertical, not a new auth code | `CRM001` source | Yes, explicit unavailable state | No vehicle purchase or test-drive API verified |
| Hotel / host | Organization kind + membership | `HOT014` | Yes, source screen with unavailable API fixture | No live availability or reservations |
| Rider / delivery partner | `RIDER` persona | `M10` driver desk | Yes, empty application/offer state | Verification and server availability required |
| Driver / fleet operator | `RIDER` or server-issued organization membership | `M10` for an individual driver | Yes for driver only | No fleet-specific dashboard contract verified |
| Worker / service professional | `WORKER` persona | `W10` worker desk | Yes, no active worker record fixture | Verification and active server grant required |
| Freelancer / agency | `PROFESSIONAL` profile or separately activated `WORKER` | `W10` source | Yes, no-worker state | `PROFESSIONAL` profile does not authorize Work actions |
| Online teacher / tutor | `TEACHER` persona and reviewed role where required | `LNT01` | Yes, empty course/batch fixtures | Teacher approval and course permissions required |
| Student / learner | `STUDENT` persona; school membership separate | `CA08` | Yes, minimal fictional/no-records view | School tenant membership and student permission required |
| Parent / guardian | `GUARDIAN` relationship and consent; not a global grant | `CA07` | Yes, empty fictional school context | Verified relationship and consent required |
| School admin / principal | School organization membership returned by API | `CA04` | Yes, zero-record aggregate fixture | School tenant, role and per-request permission required |
| School teacher | `TEACHER` plus assigned school membership | `LNT01` / school tools | Teacher workspace mounted | Course and school permissions are separate |
| Creator / channel owner | `CREATOR` profile; activation separate | `CreatorV2` / C15 | Source only | App-owned session adapter and Connect auth; direct fetch is not mocked |
| Community/channel admin | Membership/capability returned by service | `SpacesV2` / Connect | Source only | Connect session and moderation capability; no impersonation |
| Startup / business owner | `ORGANISATION` + approved membership; organization kind `startup` | `OAD001` | Yes, empty fictional organization | Approval is not entitlement; membership required |
| Organization owner / manager | Server-issued organization membership role | `OAD001` | Yes, empty fictional organization | Membership and capability checked server-side |
| Organization employee / manager | Organization role returned by membership API; `EMPLOYEE` profile alone grants no access | `EMP001` / OAD screen | Yes, source proposal/empty state | Invitation acceptance and role must be server-issued |
| College / institute / coaching | Organization kind plus Teacher/Student membership | `OAD001`, `COL*`, `CAHUB` | OAD dashboard mounted; Learn source available | Tenant membership and education role required |
| Support, reviewer, auditor, finance, limited Admin, Founder | Separate `howdi_staff` RBAC | `apps/admin` | Blocked; not impersonated | Protected staff login, MFA/step-up and capability checks |

Every `studioId` is a UI-only selector key, not a persona identifier. Business verticals, organization kinds, membership roles and staff RBAC are kept as separate categories. The Studio does not mint additional persona codes.

## Representative synthetic journeys

All eight flows below are deterministic local-only event histories. `Advance demo state`, `Reset journey` and the available rejection/cancellation branch modify only React state; refresh clears the timeline.

| Flow | Actors and lifecycle | Explicitly not represented |
|---|---|---|
| Shop / grocery | customer browse/cart → checkout preview → merchant receives/accepts → pack/handoff → delivery → customer confirms | No real order, stock, dispatch, price, cash collection, ledger, refund or payout. “Simulated COD” is a status label only. |
| Worker / freelancer | customer request → worker receives/accepts → performs/completes → customer verifies | No actual task, availability, quote amount, cash or earnings. |
| Move | customer request → driver receives/accepts → pickup → complete → customer confirmation | No real availability, vehicle, GPS, booking, fare, dispatch or emergency response. |
| Learn / school | learner request → teacher schedule → attendance preview → practice assigned/submitted → score/publish preview | No enrollment, attendance write, homework upload, grade or paid course. |
| Creator | post draft → publish event → moderation checkpoint → engagement/insight preview → brand inquiry | No real post, reaction/view count, moderation decision, membership, Boost, tip or money. |
| Organization | application → review → approval (explicitly not entitlement) → membership invite → accept preview → permission gate → audit preview | No real application decision, role grant, invitation, workspace permission or audit write. |
| Hospitality | availability → request → host review → check-in/out → confirmation | No property availability or reservation. |
| Showroom | listing → inquiry → follow-up → test-drive request → purchase gate | No inventory, lead, appointment, vehicle sale, deposit or payment. |

Pharmacy is deliberately a status-matrix entry rather than a simulated medication flow. No prescriptions, patient data, regulated dispensing or real sales are represented.

## Fixture API allowlist

`apps/customer/src/role-studio/fixtureApi.mjs` contains the only read fixtures:

- `/api/connect/home` — empty section DTOs.
- `/api/vendor/me`, `/api/vendor/orders`, `/api/vendor/products` — pending synthetic vendor and empty lists.
- `/api/v8/rides/config`, `/api/v8/rides`, `/api/v8/rides/activity` — closed preview with no applications/offers/trips.
- `/api/v8/works/worker/me` — no active worker record.
- `/api/v8/learn/teach`, `/doubts`, `/batches` — empty course/inbox DTOs.
- `/api/v8/org/spaces`, `/api/v8/org/members`, `/api/v8/org/audit` — fictional empty context; school role receives only a synthetic minimal school wrapper.
- `/api/v8/school/overview`, `/api/v8/school/me/today` — aggregate zeros and a minimal `Demo learner` record with no actual child data.

Any unallowlisted GET returns 503 `DEMO_API_UNAVAILABLE`. Any write method returns 503 `DEMO_READ_ONLY` with `requestAttempted=false` and `sent=false`. The adapter has no `fetch` call. The school context’s existing device-local selection key is scoped to the synthetic opaque session and cleared on cleanup.

## Known blocks / integration dependencies

1. Creator and Connect community views require App-owned Connect auth/session integration; CreatorV2 uses direct `fetch`, so it is intentionally not embedded in the synthetic Studio.
2. Spark streaming also uses a direct authenticated stream path and is not invoked here. The frozen Spark dock item remains the original shared component.
3. Business vertical and hospitality source modules are not all live contracts. The pages render the source’s own unavailable/error state; no success fixtures are substituted.
4. The current role-studio source base does not contain Issue #144 `0d025ce…`; the latest CA04/CA08 responsive candidate requires separate non-overlapping reconciliation before calling those newest School fixes mounted.
5. No real account, disposable PostgreSQL, hosted beta, Firebase, payment, COD, ledger or release acceptance was performed.
6. The actual authenticated role directory depends on `/api/me/identity` and `/api/me/identity/personas`; this Studio’s role selector is fictional and does not call either API.

