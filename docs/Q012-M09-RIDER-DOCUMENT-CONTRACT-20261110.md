# Q-012 M09 rider document contract

Endpoint family: `POST /api/v8/rides/applications/:code/document` and `POST /api/v8/rides/applications/:code/submit`.

## Current server contract

The caller must be the signed-in owner of the application. The application must be in `draft`, `info_requested`, `rejected` or `expired`; review/approved applications are immutable. A document request contains exactly:

```json
{"kind":"identity|licence|registration|permit|insurance|safety","image":"data:image/png;base64,..."}
```

`kind` is allow-listed. The image must be a PNG or JPEG data URL containing only base64 characters and must be at most 1,500,000 characters (the current source error text says “up to 1 MB”; that wording is not a byte-accurate limit and should be corrected in a future exact-file change). Inserts are tenant/account-bound by `application_code` plus `user_id`, and retries replace only the same document kind.

Submission requires one row for each of the six kinds (`identity`, `licence`, `registration`, `permit`, `insurance`, `safety`), a valid plate, future licence/permit/insurance timestamps, age confirmation and declaration. No other kinds are accepted.

## Conditional policy boundary

Both currently supported classes (`Auto`, `Cab`) use the same six-document contract. The source has no class-specific permit or safety exemption. Until a founder-approved class policy exists, `permit` and `safety` remain mandatory for both classes; the backend must not infer exemptions from client UI state. Any future conditional rule must be an explicit server allow-list and add negative tests for missing/extra kinds.

## Acceptance tests

Offline/source tests cover the allow-list, owner binding, locked states, malformed/oversized data URL rejection, duplicate-kind replacement, exact six-kind submission, missing permit/safety rejection and no cross-account access. PostgreSQL/authenticated HTTP tests remain separately required and were not run.
