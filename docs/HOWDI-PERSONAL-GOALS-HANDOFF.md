# Personal Goals and Manual Walking backend handoff

CHAL-01, ENG-CHALL-01 and ENG-HEALTH-01 share one backend ledger. The route is wired and unit-verified with a PostgreSQL transaction model. CW2 can integrate against this DTO while keeping the panel unavailable until the DB owner approves the schema and grants and the native Account A/B checks pass on the authorized disposable target. A missing or disabled route is an unavailable state. An authenticated `200` with an empty `goals` array is the create-goal state.

## Authentication and provisioning

- Send the active Customer Bearer session. The server derives the account ID and rejects a signed-out, expired or revoked session through the existing session lookup. The API accepts no owner or role fields. A ref owned by another account returns the same `404 GOAL_NOT_FOUND` as an absent ref.
- Use the dedicated `HOWDI_PERSONAL_GOALS=1` flag only inside the non-production Customer preview gate with `HOWDI_V8_CUSTOMER_PREVIEW=1`, `HOWDI_PREVIEW_SANDBOX=1` and an explicit `HOWDI_PREVIEW_DB_ALLOWLIST` entry for the approved disposable database. A protected `HOWDI_CONNECT_REF_SECRET` of at least 32 characters is required for writes. Its HMAC domain for goals is separate from the other consumers of the secret. Rotation during the retry window can return a conflict for an existing successful operation, with no duplicate write.
- SQL review package: `backend/schema-proposals/personal-goals-v1.sql`. It proposes four tables in `howdi_personal_goals` with scoped grants and forced RLS, no automatic DDL or migration number. The runtime transaction sets the account GUC from the authenticated session and also sends account-scoped SQL predicates. The runtime role is a trusted application principal. Force RLS is a second filter for ordinary database queries and does not protect a GUC set by a compromised application process.
- Before schema approval, verify which PostgreSQL role actually owns `public.users` and can add its foreign keys, schema creation rights of proposed owner `howdi_b0_dba`, and that `howdi_b0_runtime` has no owner/DDL/BYPASSRLS/superuser path. Require approval from the DB owner for the proposed grants and separate approval of the retention job. No persistent target or existing paused disposable database is part of this proposal.

## Endpoint and DTO

Base `/api/v8/me/personal-goals`. Success bodies include `status: "success"`. Keep the opaque `goalRef` and its loaded `version` in state scoped to the active account and session. DTOs contain no internal account IDs.

Use `Authorization: Bearer <Customer session>` for every request and `Content-Type: application/json` for POST, PATCH and PUT. Every write requires an `Idempotency-Key`. PATCH, PUT and both DELETE routes additionally require `If-Match: "<version>"`, including the quotes. The version comes from the most recently loaded `Goal.version` for that goal. There is no ETag to parse. Never attach the session or private payload to a URL.

| Method and path | Request | Success |
| --- | --- | --- |
| GET base | No query | `200 {goals: Goal[], consentVersion}` |
| POST base | `{type: "walking" \| "learning", cadence: "daily" \| "weekly", targetMinutes, timezone, consentVersion: "personal-goals.v1"}` | `201` write receipt |
| GET `/:goalRef` | Optional `?from=YYYY-MM-DD&to=YYYY-MM-DD` inclusive, with each bound at most once | `200 {goal,from,to,today,history: Day[],progress}` |
| PATCH `/:goalRef` | `{targetMinutes?,state?: "active" \| "paused"}`, with at least one field | `200` write receipt |
| DELETE `/:goalRef` | No body | `200` write receipt for removal |
| PUT `/:goalRef/days/:date` | `{kind:"progress",minutes}` or `{kind:"rest"}` | `200` write receipt |
| DELETE `/:goalRef/days/:date` | No body | `200` write receipt for removal |

`Goal` is `{goalRef,type,unit:"minutes",source:"self_reported",cadence,targetMinutes,timezone,state,startsOn,version,consentVersion}`. `goalRef` is an opaque string of the form `goal_…`, `version` is a positive integer, and `startsOn` is a goal-local civil date. Send the consent version supplied by the list response only after the user explicitly opts in. Date query parameters belong to the detail GET only. Mutations accept no query fields and reject unknown JSON fields.

`Day` is `{date,kind:"progress",minutes,source:"self_reported"}` or `{date,kind:"rest"}`.

`progress` is `{currentPeriod:{start,end,minutes,restDays,targetMinutes,state},streak,completedPeriods,badgeEligibility:[{code:"FIRST_QUALIFYING_PERIOD",eligible,financialValue:false}]}`. The period state is `open`, `qualified` or `rest`. The requested date range filters only `history`. Progress summarizes the full retained window. Render this as personal, nonfinancial eligibility. The response does not award a badge.

`write receipt` is `{status:"success",goalRef,version,replayed}`. Refetch detail after a successful write, or refetch the list after deleting a goal. The DELETE goal receipt returns the last version, without a resource to reload. A replay returns the recorded HTTP status, ref and version with `replayed:true`. That receipt may reflect a historical version. If the goal has since been deleted, reload the list and render the current state.

## Dates, rest and retry

- Goals require explicit opt-in. Store up to one goal per activity type per account, including paused goals. Move's manual walking view and Challenges both set the same dated minutes total. Neither client should add a separate daily activity record. Repeated PUT replaces rather than increments a daily total. The source is self-reported, with no sensor read, distance, calories or health inference.
- The goal fixes its IANA timezone, cadence and start date at creation. A browser timezone change does not alter the date key. Walking and learning accept integer daily minutes from 1–1440. Daily targets are at most 1440 and weekly targets 10080. Each record may cover today or the previous 28 days since the goal started. History looks back 180 days and defaults to the current week within that bound.
- Weeks start Monday in the goal timezone. The first recorded entry in a period locks its target. A target edit affects periods with no recorded target, including a still-unrecorded current period. A qualifying period counts once when its stored manual progress meets the target. An explicit rest day is neutral in a daily streak. A closed weekly period is neutral only when every eligible day is recorded as a rest day. An incomplete current period does not break yesterday's streak. Pause disables new records until resumed. Unrecorded past periods remain missing, including time spent paused.
- Each mutation requires `Idempotency-Key: <13-digit request creation time in Unix milliseconds>-<lowercase UUIDv4>`. For example, generate it once using `${Date.now()}-${crypto.randomUUID()}`. Retry the same operation with the original key, body, resource and version. Keys expire after seven days; clock tolerance is five minutes in the future. Successful requests write their receipt in the same PostgreSQL transaction. Uncertain responses, including connection loss near commit, should be retried with the original key.
- A distinct stale update receives `412`. Reload and explicitly resolve the conflict before generating a new operation key. Keep only one in-flight edit per goal in the panel. On logout or account/session switch, abort active requests, clear the private view synchronously and ignore any response captured under the previous session. An aborted write may already have committed. Discard the pending operation or keep it isolated to the original account and require fresh sign-in before any retry. Never replay another account's pending operation.
- Goal deletion removes its periods and private daily records. The idempotency record retains only request fingerprints and minimal receipt fields through the 30-day proposed purge. Account deletion removes all associated rows, including replay metadata. Reads enforce the 180-day history boundary. The SQL proposal describes an owner-controlled purge of older rows. Physical retention is a rollout dependency until the job is approved and verified.

## Response handling

Errors have `{status:"error",code,message}` and private no-store responses. All domain operations require an active session.

| Status | Code | Client behavior |
| --- | --- | --- |
| 401 | `SIGN_IN_REQUIRED` | Clear private view and reacquire the active session |
| 404 | `GOAL_NOT_FOUND` | Clear the stale detail and offer to reload the list. This is also returned for malformed goal refs and malformed date paths. |
| 400 | `INVALID_GOAL`, `UNSUPPORTED_CHALLENGE_TYPE`, `INVALID_TIMEZONE`, `GOAL_CONSENT_REQUIRED`, `INVALID_PROGRESS`, `INVALID_GOAL_DATE_RANGE`, `GOAL_DATE_INELIGIBLE`, `INVALID_IDEMPOTENCY_KEY` | Correct highlighted form inputs or reselect the goal |
| 405 | `METHOD_NOT_ALLOWED` | Integration error |
| 409 | `GOAL_TYPE_EXISTS`, `GOAL_PAUSED` | Load existing goal or resume it |
| 409 | `IDEMPOTENCY_KEY_COLLISION`, `IDEMPOTENCY_KEY_EXPIRED` | Refetch and resolve before making another write |
| 412 / 428 | `GOAL_VERSION_CONFLICT` / `GOAL_VERSION_REQUIRED` | Refetch current state and version |
| 503 | `PERSONAL_GOALS_UNAVAILABLE`, `PERSONAL_GOALS_SCHEMA_UNAVAILABLE` | Show unavailable and stop automatic retries. Preserve the original key for an uncertain in-flight write. |
| 503 | `GOAL_RETRY_UNAVAILABLE` | Keep the action pending and retry only with the original key, body and version when service is available. |

## Acceptance after the DB owner authorizes the isolated target

1. With the explicit endpoint, expected cluster identity, exact disposable database, database owner and role attested, verify the target in a read-only preflight. Fail if the target points at `howdi_b0_preview`, a paused Wave 5 database, port 5432 or an unapproved database. Use protected credentials. Perform no writes or fixture startup if the target identity differs.
2. Apply only the separately authorized proposal to that database as the approved owner. Verify forced RLS and restricted grants on all four tables. Confirm the restricted role with no actor context finds no rows and cannot create/alter objects or purge replay metadata.
3. Start isolated loopback Customer backend under the verified runtime role. Use two synthetic accounts signed in through existing native APIs. Verify no-session/cross-account reads and writes, paused/create/list/detail/record/rest/history/delete states, loss of credentials after logout, and no public account ID. Use the same accounts across Move/Learn consumer checks.
4. Run simultaneous writes with identical keys and then distinct keys with the same `If-Match`. Require a single daily row, one version bump for identical retries, and `412` for a distinct stale writer. Disable the route after tests and clean up only under the disposable database authorization.
5. Unit and focused route verification command: `node --test --test-timeout=30000 backend/tests/personal-goals.test.cjs`. Results from this command do not establish PostgreSQL or mounted HTTP acceptance.
