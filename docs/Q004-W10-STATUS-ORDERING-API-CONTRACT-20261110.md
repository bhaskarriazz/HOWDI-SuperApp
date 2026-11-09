# Q-004 W10 authoritative status API contract

Endpoint: `POST /api/v8/works/worker/status`

Frontend remains unchanged. Gemini's client handoff should target this contract only after backend and disposable-runtime acceptance.

## Request

```json
{"status":"online|busy|offline","expected_version":12,"idempotency_key":"stable-client-key"}
```

`expected_version` is the server version last observed by the caller. `idempotency_key` is required, 8–80 characters (`A-Z`, `a-z`, digits, `.`, `_`, `:`, `-`) and must be reused only for byte-equivalent logical status requests.

## Responses

| Condition | HTTP | Code | Contract |
|---|---:|---|---|
| Accepted | 200 | — | `{status, version, message}` |
| Exact replay | 200 | — | Original response plus `replayed:true`; no second write/history row |
| Invalid body/key/version | 400 | `VALIDATION`, `IDEMPOTENCY_KEY_REQUIRED`, or `INVALID_VERSION` | No mutation |
| Worker/account not owned or not active | 403 | `NOT_ALLOWED` | No mutation |
| Stale expected version | 409 | `STALE_STATUS` | Refresh authoritative state and submit only the latest user intent |
| Key reused with different status/version | 409 | `IDEMPOTENCY_CONFLICT` | Generate a fresh key; do not replay conflicting intent |
| Missing/incompatible schema | 503 | `WORKER_STATUS_UNAVAILABLE` | Fail closed; no in-memory fallback |

The transaction locks the worker row, revalidates account ownership/status, compares `status_version`, updates the worker and closes/inserts one append-only availability event, then records the request hash before commit. Concurrent requests therefore serialize and stale requests fail without duplicate history.

## Client reconciliation

On `409 STALE_STATUS`, W10 must fetch the current server version and rebase only the latest user choice. Offline retries preserve the same key only for the same payload. Logout/account switch clears in-flight status operations; responses from a prior account must not be applied to the new account.

Runtime PostgreSQL and authenticated HTTP acceptance remain pending and are not claimed by this source candidate.
