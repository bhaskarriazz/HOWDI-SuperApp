# Q-004 Connect Feed Diagnostic Patch

Review artifact only. This branch does not modify `backend/server.js`.

- Base canonical commit: `aa2d5cbe3859aa23202138f4983971a8739e3ada`
- Protected target: `backend/server.js`
- Target blob at base: `f24984924141a06ce67a94af012ad78cc68405ae`
- Patch: `q004-connect-feed-diagnostic.patch`
- Patch SHA-256: `8c907c21c5c962ccef7ddb0540077c54bc24185b4c7d6481421921daff582836`
- Hunk ranges: `21857`, `46894`, and `47020` in the base file

The proposed change attaches diagnostics only to `GET /api/connect/feed`: a generated request ID, response status, elapsed duration, a bounded error category, and a five-character SQLSTATE when the feed query raises one. It adds the request ID response header for correlation. It does not alter authentication, RBAC, feed SQL semantics, database permissions, or business logic. It does not log request headers, cookies, query parameters, account identifiers, or response/feed content.

Authorization state: pending protected-source custodian approval. Do not apply or deploy the patch before approval.
