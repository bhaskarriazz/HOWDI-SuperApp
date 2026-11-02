# Q-012-C3 — School, Events and Sports API handoff

Source-grounded frontend integration notes for the existing backend. This documents current contracts; it does not claim database/runtime acceptance. All customer routes require the existing bearer session. Do not send a user ID as actor identity.

## Organisation Events

### Member-facing organisation event administration

All routes use `X-HOWDI-Space: ORG-XXXXXX`; the header selects a Space but does not authorize access. The server rechecks active membership and capabilities on each request. A suspended membership in any role for that same organisation is an access hold; another still-active role does not bypass it. Access returns only after the suspended membership state is explicitly resolved.

| Method and path | Input / behavior |
|---|---|
| `GET /api/v8/org/events/list` | List visible events for the selected Space; requires `events.view` or `events.manage`. |
| `GET /api/v8/org/events/detail?code=EVT-…` | Event details; draft details are organizer-only. |
| `GET /api/v8/org/events/registrations?code=EVT-…` | Organizer-only registration list and counts. |
| `GET /api/v8/org/events/report?code=EVT-…` | Organizer-only attendance/report summary. |
| `GET /api/v8/org/events/sessions?code=EVT-…` | Event schedule visible to event viewers; draft schedule is organizer-only. |
| `GET /api/v8/org/events/attendance?code=EVT-…` | Organizer-only attendance summary. |
| `POST /api/v8/org/events/create` | `{title,details?,starts_at,ends_at,venue?,capacity?,visibility?}`; visibility is `members` or exact-code access. Creates a draft; HTTP 201. |
| `POST /api/v8/org/events/update` | `{code,...partial event fields}`; organizer-only; HTTP 201. |
| `POST /api/v8/org/events/status` | `{code,to,reason?}`; `to` is `open`, `closed` or `cancelled`; cancellation requires a reason; HTTP 201. |
| `POST /api/v8/org/events/organisers` | `{code,userId,active?}`; requires `events.manage`; target must be an active member. The UI should select a person by handle and send the resolved member identifier only where the route contract requires it. |
| `POST /api/v8/org/events/invite` | `{code,userId}`; organizer-only. |
| `POST /api/v8/org/events/checkin` | `{code,userId}`; organizer-only and only registered people can be checked in. |
| `POST /api/v8/org/events/register` / `cancel` | `{code}`; caller is derived from the session; registration is free and capacity may place a registrant on a waitlist. |
| `POST /api/v8/org/events/sessions/add` | `{code,title,starts_at,ends_at,room?,host_note?}`; organizer-only; session must fit inside the event. |
| `POST /api/v8/org/events/sessions/remove` | `{code,session:SES-…}`; organizer-only. |

Success envelopes are `{status:"success",item:...}` or `{status:"success",rows:[...]}`. The dispatcher returns HTTP 201 for POST and 200 for GET. Errors use `{status:"error",code,message}`. Capacity, status transitions, organizer permission and audit writes are server-enforced. There are no tickets, fees, payment intents or money operations in this module.

### Member event actions (no Space header)

These are session-owned routes: `GET /api/v8/org/events/mine`, `GET /api/v8/org/events/lookup?code=EVT-…`, `POST /api/v8/org/events/join {code}`, `POST /api/v8/org/events/leave {code}`, and `POST /api/v8/org/events/respond {code,accept}`. `accept:false` declines an invitation; accepting joins or waitlists according to capacity. Responses use the same success envelope and 200/201 status convention.

Source: `backend/org/org-routes-v8.cjs` (`MODS['/events/']`, `EVTFN`) and `backend/org/org-events.cjs`.

## Sports

Base path `/api/v8/sports`; bearer session required. The profile is owned by the session account. Team, venue, tournament, match and academy references are public codes (`TEM-`, `VEN-`, `VBK-`, `TRN-`, `MAT-`, `ACD-`, `TRS-`). Unknown or unauthorized private codes return 404. Every mutation is written to `howdi_sports_events`.

| Capability | Routes and request fields |
|---|---|
| Profile | `GET/PUT /profile`; PUT `{adult_confirmed:true,roles?,sports?,level?,city?,bio?,discoverable?}`. Adult confirmation is required before creating/joining activities. |
| Discovery | `GET /find?kind=players\|teams\|venues\|tournaments\|academies&sport=&city=`; discoverability is opt-in and results are signed-in only. |
| Teams | `GET/POST /teams`; create `{name,sport,city?,looking_for_players?,discoverable?}`. Team code routes support detail, invite, respond, request, decide, leave and remove. Captain checks and active membership are enforced. |
| Venues | `GET/POST /venues`; create `{name,sports,city,address?,open,close,slot_minutes,days,discoverable?}`. Venue code routes provide detail, availability, booking, owner bookings and decisions/cancellation. Booking input includes `{day,start,team?,note?}`; a confirmed slot cannot overlap another confirmed booking. |
| Tournaments | `GET/POST /tournaments`; create `{name,sport,city?,max_teams,starts_on?,ends_on?,discoverable?}`. Code routes cover detail, status, team registration/decision/withdrawal and fixture generation. |
| Matches | `GET/POST /matches`; friendly match create `{home,away,scheduled_at?,venue_text?}`. Match code routes support detail, propose result `{home_score,away_score}`, confirm, dispute and cancel. Standings count confirmed results only. |
| Academies | `GET/POST /academies`; create `{name,sport,city,about?,discoverable?}`. Academy sessions support listing/creation; session routes support join, leave, coach cancellation/attendance and `GET /sessions/mine`. Capacity queues people as booked or waitlisted. |

Responses use `{status:"success",...payload}`; created records return 201 and reads/updates generally return 200. Sports is free-only: venue bookings, tournaments and academy sessions explicitly return `payment:"not_collected"` or `fees:"not_collected"`; do not add checkout or charge UI from these contracts.

Source: `backend/sports-v8.cjs` route map and `backend/tests/v8-customer-pg/15-sports.cjs` (database runner not executed in this environment).

## Existing handoffs

- School: [`docs/school/API-CONTRACT.md`](../school/API-CONTRACT.md); tenant selection and role checks use `X-HOWDI-Space`, except invitation preview/claim flows.
- Website Studio: [`docs/handoffs/Q012-C-B1-API-CONTRACT.md`](Q012-C-B1-API-CONTRACT.md); authenticated, active-organisation membership, `web.view`/`web.edit`, and mandatory idempotency key for draft creation.

## Acceptance gaps

The committed PostgreSQL suites remain the source for cross-tenant and authorization runtime evidence: `backend/tests/org-pg/22-events-community.test.cjs`, `backend/tests/org-pg/24-events-sessions-comments.test.cjs`, `backend/tests/school-pg/`, and `backend/tests/v8-customer-pg/15-sports.cjs`. They require the authorized disposable PostgreSQL environment and are not claimed as run here.
