# Q-004 Connect Feed Diagnostic Patch — Revision 1

Immutable review artifact only. The protected source file is not modified by this branch.

- Canonical base commit: `aa2d5cbe3859aa23202138f4983971a8739e3ada`
- Protected target: `backend/server.js`
- Target blob at base: `f24984924141a06ce67a94af012ad78cc68405ae`
- Patch SHA-256: `fbb03f9b3b516a42dcf7538e6e47e9d1ada56c2a28eff5d17cab2952736ecdb7`
- Hunk ranges: `21857`, `46894`, and `47020` in the base file
- Supersedes review artifact commit: `7bfe9ab342a52bea885081af88c308125cc66060`

Revision 1 preserves existing `Access-Control-Expose-Headers` values, adds `X-HOWDI-Request-ID` only if absent (case-insensitive), and changes no origin or credential headers. The patch remains scoped to `GET /api/connect/feed`; it introduces no authentication, RBAC, SQL semantics, database permission, or business-logic change. Diagnostic output includes only request ID, fixed route/method, status, duration, bounded error category, and validated SQLSTATE. It excludes credentials, query values, account IDs, and feed content.

Verification: patch apply check PASS; disposable candidate `node --check` PASS; exposed-header preservation 4/4 PASS. The patch has not been applied to the protected file or deployed. Protected-source authorization remains pending.
