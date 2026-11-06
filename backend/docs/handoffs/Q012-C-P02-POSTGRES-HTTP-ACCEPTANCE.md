# Q-012-C P-02 — PostgreSQL and authenticated HTTP acceptance

Status: prepared test contract; not executed. Use only an explicitly authorized disposable PostgreSQL target.

## Preconditions

1. Establish the canonical owner-managed bootstrap for `public.user_preferences`. In the current source, the table is created only by legacy startup DDL in `backend/server.js`; no versioned migration in the 0001–0035 checkout creates it. Do not launch the backend with a privileged database role to work around this gap.
2. Apply the reviewed additive P-02 migration through the approved migrator to the disposable database. Verify its fingerprint and columns before starting the server under the restricted runtime role. Migration number is unassigned.
3. Use two synthetic user accounts A/B and separate authenticated sessions from the existing identity/session test harness. Never pass account IDs from the test caller as the authoritative identity.
4. Snapshot both users' legacy and UI preference columns before each negative test. Capture status, response JSON, selected database rows and transaction outcome; redact tokens and credentials.
5. Record PostgreSQL/Node versions, target identity and runtime/migrator role assertions. Do not disable RLS or use a superuser for HTTP requests.

## HTTP cases

| Case | Setup/request | Expected result | Database assertion |
|---|---|---|---|
| Pre-migration compatibility | Start with the canonical legacy table but without the P-02 columns/constraints; GET and PUT with an explicit P-02 body | GET keeps the legacy response and omits both `ui_preferences` fields; P-02 PUT returns generic 503 `UI_PREFERENCES_UNAVAILABLE` | No P-02 SQL/write is attempted; legacy row and audit/business state remain unchanged. Repeat with a catalog-check error to prove fail-closed behavior. |
| First UI read after migration | GET `/api/preferences/me` with user A's valid session and no saved UI document | 200; `ui_preferences: {}` and version `0`; no `user_id` disclosure | Existing preference row and legacy values are unchanged except the endpoint's pre-existing lazy row creation if needed. |
| First save | A PUTs a valid schema-1 document with `ui_preferences_version: 0` | 200, version `1` | Only A's row gains document/version; legacy fields unchanged. |
| Existing-row first-save race | Two independent A sessions concurrently PUT different documents at version `0` | Exactly one 200 and one 409; conflict returns current document/version | A version is exactly `1`, not `2`; one winning document persists. |
| Versioned update | A PUTs at current version `1` | 200, version `2` | Document updated once; version increments once. |
| Stale writer | A PUTs with an old expected version | 409 `UI_PREFERENCES_CONFLICT`, with latest UI document/version | No stale document overwrites the winner; version unchanged by the refused request. |
| Existing-version race | Two A sessions concurrently PUT the same observed version N | Exactly one 200 and one 409; current version N+1 | One update only; no lost update. |
| Account isolation | B saves a distinct marker; A attempts `/api/preferences/me` with outer `user_id`/`userId` values and query IDs naming B, and tries the retired numeric `/api/preferences/:id` route | `/me` remains bound to A's session regardless of caller-supplied IDs; the retired numeric route returns 410. Unknown keys inside `ui_preferences` return 400. | A's request can affect only A. B's marker/version remain byte-for-byte unchanged; A cannot read B's document. |
| Invalid documents | Wrong schema, unknown top-level/nested keys, wrong primitive types, invalid enum/quality, malformed triplets, absent/invalid version | 400 | No P-02 write and no version increment. |
| Oversize document | UTF-8 JSON exceeds 8,192 bytes | 400 | No write; pre/post snapshot equal. |
| Legacy compatibility | A sends the existing legacy preference request body without `ui_preferences` | Existing response/behavior retained | `ui_preferences` and its version are unchanged. |
| Unauthenticated | GET/PUT without a valid session | Existing authentication denial | No row or audit/business mutation attributable to the request. |

Run first-save and existing-version races repeatedly using truly concurrent HTTP requests (barrier/latch before request release), not a sequential fake pool. Assert one winner and a 409 loser every iteration. Repeat with different request payloads to prove the loser never replaces the winning document.

## SQL invariants to inspect

- Version CAS is a single statement: `UPDATE ... WHERE user_id=$1 AND ui_preferences_version=$3 RETURNING`, followed by a version-zero-only insert CTE with `ON CONFLICT (user_id) DO NOTHING`. No request body identity enters the query parameters.
- After a zero-row write, the handler reads the current row and returns HTTP 409. Verify the conflict payload contains only UI fields and does not reveal internal account IDs.
- DB constraints enforce nonnegative versions and document/schema coherence. Verify malformed direct writes fail without bypassing API validation.
- Compare legacy columns and `updated_at` behavior against the established endpoint contract; no unrelated preference or analytics settings may change.

## Required report

Keep these results separate: unit/fake-pool tests, PostgreSQL SQL/migration checks, and authenticated HTTP tests. Include exact commands, test counts, raw sanitized logs, target fingerprint, roles, before/after row snapshots for A/B, race winner/loser counts, and teardown proof. Any unavailable gate remains BLOCKED; mocked results do not count as PostgreSQL or HTTP acceptance.
