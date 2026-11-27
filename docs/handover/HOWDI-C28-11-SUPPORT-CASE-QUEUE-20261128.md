# C28-11 | Admin support case queue | 28 November 2026

The existing support case module already provides staff-only detail, create, claim/release, notes, status transitions, escalation and append-only case/audit histories. This increment adds filtering and subject search only. The separate read-only operations support queue remains as delivered.

## CW2 contract

`GET /api/admin/support-cases` works with a named, active individual Admin staff session and the explicit **platform** `support.case.read` grant. An organisation-scoped grant is insufficient. `POST /api/admin/support-cases` and `PATCH /api/admin/support-cases/:caseId` retain the explicit platform `support.case.update` and recent MFA requirements.

Query parameters are optional and combine as AND:

| Parameter | Values |
| --- | --- |
| `status` | `OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`, `ALL` |
| `module` | `PLATFORM`, `CONNECT`, `SHOP`, `WORKS`, `LEARN`, `MOVE`, `ALL` |
| `priority` | `LOW`, `NORMAL`, `HIGH`, `URGENT`, `ALL` |
| `assignment` | `me`, `assigned`, `unassigned`, `all`. The server resolves `me` from the session. |
| `q` | Optional 2–100 character case-insensitive literal subject substring. SQL searches the redacted subject. It does not search notes, reference identifiers or staff fields. |
| `limit`, `offset` | Defaults 50 and 0. Cap 100 records and offset 1,000,000. |

Example `GET /api/admin/support-cases?status=OPEN&module=SHOP&priority=URGENT&assignment=me&q=invoice&limit=25&offset=0`.

```json
{"status":"success","count":0,"cases":[],"limit":25,"offset":0}
```

Count is the total number of matching cases, not the length of `cases`. Count and ordered page share a single repeatable-read transaction. Keep the existing case row DTO. The audit records the selected filters and whether a search occurred. It excludes the search term, and the request handler withholds rows if that audit write fails. Do not log request query strings at the Admin ingress.

- An invalid filter returns `400 INVALID_STATUS`, `INVALID_MODULE`, `INVALID_PRIORITY`, `INVALID_ASSIGNMENT` or `INVALID_SEARCH`. No queue I/O occurs after validation failure.
- Missing session is rejected at the Admin gate. Missing platform permission returns `403`.
- Missing or incorrectly granted support case schema returns `503 ADMIN_CASE_SCHEMA_NOT_READY`. It does not trigger runtime DDL.
- Queue or audit error returns `500 SERVER_ERROR`. Display a retryable error state rather than an empty queue.

## Remaining C28-11 gates

The HTTP boundary, pagination, filters, transaction and audit contract are covered by a mocked test suite. The DB owner must verify restricted grants, PostgreSQL search/redaction behavior and audit durability on an approved disposable target. C28-04 still owns the legacy case locator's public-reference review. Cross-domain approval queues and reports require their own explicit authorization and persisted entity contracts. This increment does not synthesize them or change case references.
