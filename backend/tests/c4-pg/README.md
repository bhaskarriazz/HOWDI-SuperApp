# C4 PostgreSQL target-guard and startup review

## Isolated database target contract

`target-guard.cjs` is a standalone CommonJS validator. It has no PostgreSQL, socket, filesystem, child-process, or application dependency. Call the appropriate validator synchronously before constructing a `pg` `Pool`/`Client`, spawning a server, or issuing DDL/DML.

The approved planning target is PostgreSQL 16 at `127.0.0.1:55433` only:

- Identity: `howdi_q012c_c4_identity_20261103_preview`
- Organisation: `howdi_q012c_c4_org_20261103_preview`
- MFA generated names: `howdi_mfa_<current-process-id>_preview` and `howdi_mfactl_<current-process-id>_preview`
- Runtime roles: `howdi_c4_app` (Identity), `howdi_app` (Organisation)
- Migration role: `howdi_migrator` (Organisation)
- Test-runner role: `howdi_c4_test_runner`
- Optional cluster-local setup identity: `howdi_c4_cluster_admin`; never a runtime role

All database URLs must be explicit, use the exact host/port/database/role combination, include synthetic credentials, and contain no query or fragment overrides. Any nonempty ambient libpq target variable is rejected. The guard returns sanitized target metadata and error codes; it never includes a URL or password in error output. Local HTTP targets must use explicit plain HTTP, `127.0.0.1`, a non-default port, and no credentials, path or query.

Example ordering (illustrative only; this is not authorization to run database tests):

```js
const guard = require('./c4-pg/target-guard.cjs');
const targets = guard.validateIdentityTargets(process.env); // throws before pg is loaded
const { Pool } = require('pg');
const testPool = new Pool({ connectionString: targets.runnerUrl });
```

The standalone unit command is `node --test backend/tests/c4-pg/target-guard.test.cjs`. It uses synthetic URL strings and a module-load stub; it opens no sockets and creates no database clients.

## Startup side-effect inventory at source baseline `c50e91d9778460fbca41df4701e13bdfdccd1d90`

Read-only inspection of `backend/server.js` found:

- Line 1 loads dotenv; line 127 constructs the general `pg` pool from `DATABASE_URL`.
- `initializeDatabase()` begins at line 730 and contains extensive DDL/backfills. The main startup sequence around lines 58271–58420 awaits `ensureHowdiCoreIdentityTables`, Learn & Earn compatibility, `initializeDatabase`, HPay, Shop, Vibe, Works and many versioned schema initializers before completing boot.
- Lines 58436 and 58439 schedule startup and recurring tracking reconciliation work.
- Lines 58618–58620 ensure the auth-throttle store and install audit-token redaction; the latter can update existing audit rows. Line 58623 schedules a second redaction pass.
- The listener is created at line 58625.
- Additional module-scope schema initializers run after this point, including Works, Shop, Learn, HPay, cross-pillar, Admin and security tables (representative calls at lines 58780, 58836, 59012, 59413, 60609, 61017, 61426, 61984, 62139, 62289, 62448 and 62592). A separate housekeeping interval is registered at line 62104.

These effects are distributed across the file and span before and after listener startup. A safe privileged-bootstrap/restricted-runtime split cannot be implemented by toggling one startup flag. This package makes no server change and does not claim the restricted app role can boot the current server. A later design must isolate all schema creation/backfill and startup repair work from HTTP, workers, timers and external integrations before runtime acceptance.

## Privileged bootstrap versus restricted HTTP runtime

For a future approved disposable environment, the cluster-local setup identity should create the databases and synthetic roles. A dedicated schema owner/migrator should apply only reviewed migrations and fixture setup. The HTTP application role must remain a non-owner with the minimum required DML and sequence privileges, without superuser, owner membership or `BYPASSRLS`. The test-runner role is separate from the app role and must not be passed to `server.js`.

The bootstrap/runtime boundary and schema fingerprint remain unimplemented. A future fingerprint should be created by the owner/migrator in an owner-controlled database object, with the runtime role granted read-only access. It must cover the approved schema catalog, compare the expected database identity and restricted role before listening, and fail closed on absence or mismatch. No process-writable file or environment value should be authoritative. The runner's ability to replace fingerprint evidence must be denied by database ownership and grants. This is a design requirement only; no database object or fingerprint has been created.

## OTP artifact isolation proposal

The signup runner's existing OTP adapter writes to the fixed `backend/.dev-otp-log.jsonl` path. Future execution should use a separate disposable Git checkout outside the source working tree. Before startup, a launcher must confirm the checkout root and backend root resolve to that checkout, the checkout differs from the source checkout, and the exact fixed OTP path does not already exist or resolve through a symlink. Signup must refuse an existing artifact and never delete or truncate it. Preserve the generated log after a run; use a newly created disposable checkout for another run. This package did not read, delete, overwrite or rewrite any existing OTP artifact.

## Execution boundary

This commit contains only a standalone validator, its offline unit tests and this review record. It does not connect to PostgreSQL, create databases or roles, apply migrations, start `server.js`, perform signup/MFA/Organisation tests, alter secrets, or change production behavior. PostgreSQL execution remains blocked pending a separate approved disposable environment and reviewed startup separation.
