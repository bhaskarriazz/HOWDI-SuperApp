# Customer storage scope and backend integration

## My Time and Walking

`GET /api/me/identity/storage-scope` uses the current Customer Bearer session. It accepts no query parameters and reads no body. It skips session activity writes and compatibility hash upgrades. Existing identity and auth responses keep their current shapes.

| Status | Response |
| --- | --- |
| 200 | `{"status":"success","storage_scope":"hs1.<43 base64url characters>"}` |
| 400 | `{"status":"error","code":"INVALID_ACCOUNT_STORAGE_SCOPE_PARAMETER"}` |
| 401 | `{"status":"error","code":"SIGN_IN_REQUIRED"}` |
| 405 | `{"status":"error","code":"METHOD_NOT_ALLOWED"}` with `Allow: GET` |
| 503 | `{"status":"error","code":"ACCOUNT_STORAGE_SCOPE_UNAVAILABLE"}` |

All responses use `Cache-Control: private, no-store` and `Vary: Authorization`. The backend derives the scope with a purpose-specific HMAC over the canonical existing account key. No username, raw ID, session identifier, credential, or key is returned. The same account receives the same namespace across authorized sessions and handle changes within one logical deployment. Different accounts receive different namespaces. The scope provides no authorization and no API accepts it as proof of identity.

Provision `HOWDI_CUSTOMER_STORAGE_SCOPE_KEY` via the protected backend secret store. Generate 32 bytes with a cryptographic random source and encode as unpadded base64url. Use one stable key across serving instances of the same logical deployment, with a different key for unrelated deployments or database copies. Missing or invalid configuration fails closed, including development. A key change creates new empty namespaces. Keep old namespaces inaccessible by default and handle any authorized recovery separately. No database column or new grant is needed.

### Client sequence

1. After the existing Customer auth state confirms sign-in, capture the current session boundary, `authEpoch` and live host instance. Fetch the scope through the existing authenticated API client with `cache: no-store` and an `AbortSignal`. Use only the configured HOWDI API origin. Keep the resolved value in memory and accept it only if the same instance and boundary are still active and the value matches the DTO format.
2. Use distinct namespaced keys such as `howdi.my-time.v2:<scope>` and `howdi.walking.v2:<scope>`. Gate every initial read, render, write, background operation, cross-tab event and async settlement on the live session boundary, epoch and resolved scope. A cached value alone cannot activate a namespace. For storage events check the exact current key and reread only that key.
3. On logout, observed session expiry/revocation, Account A → B, same-account reauthentication, or host teardown, synchronously suppress the old snapshot. Abort requests and discard pending writes and subscriptions. Only re-open storage after the current session has resolved a new scope response. The same-account scope can then reopen the same history. Without a valid fresh response, leave account history unavailable; keep any guest experience separate.
4. Never derive scope from a username, local user profile, raw account ID or prior token. Do not read, import or list username-keyed buckets. Reusing a handle can attach another account's old records. Keep scope out of URLs, telemetry, profile DTOs and headers. Browser storage isolates this application's account views. It cannot protect data from scripts with the same-origin access or a person with device access.

Antigravity's acceptance should cover A → B and back, sign-out and same-account reauthentication, handle rename and reuse, old scope fetches settling after a switch, stale queued writes and storage events, failed scope requests and unmount. Use native accounts in an authorized environment for runtime evidence.

## Narrow source reconciliation

- In `backend/server.js` take only the read-only opt-in in `getSessionUserFromRequest`, the two handler constructions beside `personalGoals`, and their early dispatch before the generic request URL logger. Preserve the default session behavior for all current callers. Do not send SHIST-01 cursor query strings to proxy access logs.
- Take `backend/customer-account-storage-scope.cjs` as the exact owner DTO. Apply the existing `backend/private-social-history.cjs` update with the serving hold intact. See [the SHIST-01 handoff](HOWDI-PRIVATE-SOCIAL-HISTORY-HANDOFF.md).
- Preserve the timestamp projection from `f7fb5e1` and take the two `backend/connect-home-k5a.cjs` hunks for `postByCode`. The typed detail route now uses the compiled query for the active timestamp mode and the normal visibility predicates. Feed, Home and detail consumers use `published_at` with a `created_at` fallback. See [the scheduled publication hunk guide](HOWDI-`SCHEDULED`-POSTS-RELEASE-HANDOFF.md).
- DATE-01 uses `GET /api/search` with the existing date/creator filters and `timestamp_basis` contract. The date-filtered Posts/Articles basis is `created_at`; Vibe uses `published_at`. Keep the filter set and cursor fenced to the live session. See [the DATE-01 handoff](HOWDI-CONNECT-DATE-SEARCH-HANDOFF.md).
- Private Vibe uses the same live-session fence for one authorized bounded Blob fetch from the exact configured API origin. Abort stale requests, clear the media source and revoke its object URL on boundary or media changes. The deliberate seek uses the local Blob after metadata is ready. Never retry private media anonymously or attach a Bearer to an unvalidated URL. See [the authenticated Vibe contract](HOWDI-20261125-VIBE-BACKEND-HANDOFF.md).

The Search, preview-gate and Vibe code from the earlier review commits needs no new patch for this handoff. Compare hunks against the target integration checkout before applying and preserve unrelated edits.

## Scheduled-publication decision matrix

| Decision | Owner and prerequisite |
| --- | --- |
| Named revision-bound approvers and revokers | Founder must designate the humans and whether independent reviewer separation is required. No current grant authorizes these operations. |
| New RBAC and authority invalidation | Founder approves exact platform permissions. Security and DB owner review active native staff, fresh MFA, auditable provenance, and how revoking an issuing grant affects pending approvals under concurrent publication. |
| Historical due and future `SCHEDULED` rows | Founder decides review, author communication and any later disposition after an approved aggregate inventory. Keep all historical rows intact and out of public reads while they are uncommitted, regardless of planned time. |
| Disposable test authorization | DB owner records exact cluster, disposable database, OID, runtime roles and allowed operations before any PostgreSQL fixtures. |
| SQL and grants | DB owner approves only the reviewed proposals, owner boundaries and narrowly scoped executors. Resolve legacy wildcard DTO projections before introducing scheduling columns. |
| Worker activation | Separate Founder release authorization follows disposable results for publisher/cancel orderings, replay, revocation, inactive authors and visibility before and after commit. No automatic enrollment or worker activation. Cancel on a pending managed row returns it to Draft. Published rows are preserved. |
