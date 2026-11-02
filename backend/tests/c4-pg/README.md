# C4 PostgreSQL target-guard and startup review

## Isolated database target contract

`target-guard.cjs` is a standalone CommonJS validator. It has no PostgreSQL, socket, filesystem, child-process, or application dependency. Call the appropriate validator synchronously before constructing a `pg` `Pool`/`Client`, spawning a server, or issuing DDL/DML.

The approved planning target is PostgreSQL 16 at `127.0.0.1:55433` only. No command in this package has connected to it:

- Identity: `howdi_q012c_c4_identity_20261103_preview`
- Organisation: `howdi_q012c_c4_org_20261103_preview`
- MFA generated names: `howdi_mfa_<current-process-id>_preview` and `howdi_mfactl_<current-process-id>_preview`
- Runtime roles: `howdi_c4_app` (Identity), `howdi_app` (Organisation)
- Migration role: `howdi_migrator` (Organisation)
- Test-runner role: `howdi_c4_test_runner`
- Optional cluster-local setup identity: `howdi_c4_cluster_admin`; never a runtime role

All database URLs must be explicit, use the exact host/port/database/role combination, include synthetic credentials, and contain no query or fragment overrides. Any nonempty ambient libpq target variable is rejected. The guard returns sanitized target metadata and error codes; it never includes a URL or password in error output. Local HTTP targets must use explicit plain HTTP, `127.0.0.1`, an ephemeral-range port (49152–65535), and no credentials, path or query.

### Runner environment contract (not an execution authorization)

- Signup: `SIGNUP_PG_URL` is `howdi_c4_test_runner` on the identity preview DB; `SIGNUP_APP_PG_URL` is `howdi_c4_app` on that DB; `C4_SOURCE_CHECKOUT_ROOT` and `C4_DISPOSABLE_CHECKOUT_ROOT` identify distinct Git checkouts. The runner refuses if the fixed OTP log already exists or is a symlink, and never deletes it.
- Organisation: `ORG_TEST_APP_URL` and `ORG_TEST_MIGRATOR_URL` target only the approved Organisation DB as `howdi_app` and `howdi_migrator`. Optional setup URL must use `howdi_c4_cluster_admin` on that same preview DB.
- MFA enforcement: `ADM_MFA_PG_URL` is the dedicated `howdi_c4_cluster_admin` on maintenance database `postgres` and is used only by the runner to create/drop `howdi_mfa_<pid>_preview`; `ADM_MFA_TESTER_PG_URL` and `ADM_MFA_APP_PG_URL` are base identity DB URLs for the test-runner and application roles. The guard derives the exact per-process database URL for each role before any pool is created.
- MFA controls: same contract with `ADM_MFA_CTL_*` names and `howdi_mfactl_<pid>_preview`.
- Actual-server Organisation gate: `ORG_SERVER_TESTER_DB_URL` is the identity test-runner URL, `ORG_SERVER_LEGACY_DB_URL` is the identity app URL, and `ORG_SERVER_ORG_DB_URL` is the Organisation app URL. The two application URLs intentionally address separate pillar databases.
- Onboarding/persona runners: require explicit `DATABASE_URL`, `APP_DATABASE_URL`, `BASE`, and the exact `OTP_LOG` path inside the disposable checkout. `identity-restore.cjs` additionally requires `ORG_DATABASE_URL` on the Organisation preview DB using the distinct synthetic test-runner role. These readers may consume a preserved OTP file but cannot overwrite or remove it.

All these checks execute synchronously before PostgreSQL clients/pools or backend server children are created. The exact test target and environment still require separate runtime authorization. The existing `server.js` performs startup DDL, audit-row mutations, timers and post-listen schema initialization; restricted-role boot is therefore not yet supported or verified. Do not run these HTTP/database tests until an independently reviewed bootstrap/runtime separation and an authorized disposable PostgreSQL instance exist.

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

- Line 1 loads dotenv; line 127 constructs the general `pg` pool from `DATABASE_URL` at module initialization.
- `initializeDatabase()` begins at line 730 and contains extensive DDL/backfills. The main startup sequence around lines 58271–58420 awaits `ensureHowdiCoreIdentityTables`, Learn & Earn compatibility, `initializeDatabase`, HPay, Shop, Vibe, Works and many versioned schema initializers before completing boot.
- Lines 58436 and 58439 schedule startup and recurring tracking reconciliation work.
- Lines 58618–58620 ensure the auth-throttle store and install audit-token redaction; the latter can update existing audit rows. Line 58623 schedules a second redaction pass.
- The listener is created at line 58625.
- Additional module-scope schema initializers run after this point, including Works, Shop, Learn, HPay, cross-pillar, Admin and security tables (representative calls at lines 58780, 58836, 59012, 59413, 60609, 61017, 61426, 61984, 62139, 62289, 62448 and 62592). A separate housekeeping interval is registered at line 62104.

These effects are distributed across the file and span before and after listener startup. A safe privileged-bootstrap/restricted-runtime split cannot be implemented by toggling one startup flag. This package makes no server change and does not claim the restricted app role can boot the current server. A later design must isolate all schema creation/backfill and startup repair work from HTTP, workers, timers and external integrations before runtime acceptance.

### Safe separation proposal for Claude Main

1. Inventory and classify every `ensureSchema`, `initializeDatabase`, backfill, redaction, seed, timer and external-job call before changing startup. Map each DDL writer to a versioned, forward-only migration owned by the migrator; do not start `server.js` as a migration mechanism.
2. Add an isolated migration/bootstrap command that imports only reviewed migration modules, takes an advisory lock, records applied versions, and runs under `howdi_migrator`. It must not import or instantiate the HTTP server, register workers/timers, contact providers, or mutate audit history.
3. Make normal server boot perform only read-only preflight: verify the exact database name/address, `current_user`/`session_user`, absence of superuser/owner/`BYPASSRLS` capability, and a schema fingerprint stored in a migrator-owned relation that runtime can only SELECT. Missing or mismatched evidence must exit before listener creation.
4. Construct the runtime pool with the dedicated application URL only after preflight. Move recurring tracking, audit-redaction and housekeeping work to separately owned worker commands with explicit roles and side-effect tests; migrate existing redaction/backfill behavior separately and preserve current records.
5. Prove cold start, second-instance startup, migration retry/recovery, concurrent startup locking, and HTTP behavior under distinct owner/migrator/app/test-runner roles in a disposable PostgreSQL environment before considering any compatibility promotion.

This proposal is for review only. It does not authorize server refactoring, migrations, database objects or test execution. A complete call-site manifest and catalog evidence are prerequisites; current runtime startup has not been proven safe under the restricted role.

## Privileged bootstrap versus restricted HTTP runtime

For a future approved disposable environment, the cluster-local setup identity should create the databases and synthetic roles. A dedicated schema owner/migrator should apply only reviewed migrations and fixture setup. The HTTP application role must remain a non-owner with the minimum required DML and sequence privileges, without superuser, owner membership or `BYPASSRLS`. The test-runner role is separate from the app role and must not be passed to `server.js`.

The bootstrap/runtime boundary and schema fingerprint remain unimplemented. A future fingerprint should be created by the owner/migrator in an owner-controlled database object, with the runtime role granted read-only access. It must cover the approved schema catalog, compare the expected database identity and restricted role before listening, and fail closed on absence or mismatch. No process-writable file or environment value should be authoritative. The runner's ability to replace fingerprint evidence must be denied by database ownership and grants. This is a design requirement only; no database object or fingerprint has been created.

## OTP artifact isolation

The signup runner's OTP adapter writes to the fixed `backend/.dev-otp-log.jsonl` path. It requires a separate disposable Git checkout outside the source working tree. Before startup it checks the resolved checkout and backend roots, requires the exact fixed OTP path to be absent, and rejects symlinks. Signup never deletes or truncates an artifact. Preserve a generated log after a run; use a newly created disposable checkout for another signup run. Existing onboarding readers require that same exact path, require a nonempty regular non-symlink file, and reject a detected hardlink alias to source evidence. This reader-side check cannot prove that an already-running HTTP server writes OTP output into the same disposable checkout; a future runtime launcher must start the server from the disposable checkout with the sanitized child environment. This implementation did not read, delete, overwrite or rewrite any OTP artifact.

## Execution boundary

This commit contains only a standalone validator, its offline unit tests and this review record. It does not connect to PostgreSQL, create databases or roles, apply migrations, start `server.js`, perform signup/MFA/Organisation tests, alter secrets, or change production behavior. PostgreSQL execution remains blocked pending a separate approved disposable environment and reviewed startup separation.
