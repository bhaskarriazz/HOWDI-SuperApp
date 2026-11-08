# Q-004-F5-R2 Reproducibility and Schema-Defect Package

Status: READY FOR INDEPENDENT RETEST after source-custody and environment checks. No production migration, merge, deployment or payment change is included.

## Source custody

- Repository: `bhaskarriazz/HOWDI-SuperApp`
- Local branch: `codex/q004-f5-backend-runtime-acceptance`
- Tip: `a2e26f91acaab9e387f27410bce22ed41c908e43`
- F5 base: `441041f325956f3073808812a3e0268508676b74`
- Fixture correction: `806ef7a430304717b557114a45395a07fa89a3e7`
- Complete reachable-history bundle: `HOWDI-Q004-F5-R2-full-history.bundle`
- Bundle SHA-256: `F17D3AE61D32B691AC777F1890C1786D118157818406E6279220DF6615D186EF`
- Bundle size: 25,341,600 bytes
- `git bundle verify`: complete history; ref `HEAD` resolves to the tip above.

The bundle is a complete reachable history for this custody branch, not a manually reconstructed source tree. The connected GitHub remote still has no matching F5 branch; independent review must use the bundle or Drive artifact.

## Clean-room disposable PG16 procedure

Use a new temporary cluster only. Do not contact ports 5432 or 55432 and do not reuse an existing PostgreSQL data directory.

1. Create a new data directory and synthetic owner role.
2. Record `pg_controldata` system identifier, data directory, listener and OS user.
3. Start with a temporary loopback-only HBA; verify `inet_server_port()=55433`, `current_database()`, `current_user` and the expected system identifier before any database creation.
4. Create one disposable database from a clean template.
5. Owner bootstrap only: create `public.howdi_auth_throttle` with the reviewed SR-02 columns, composite primary key and `howdi_auth_throttle_updated_idx`.
6. Install backend dependencies with `npm install --no-save --package-lock=false --ignore-scripts` in the isolated checkout.
7. Run the affected suites:

```powershell
$env:ROUTES_PG_URL='postgresql://<synthetic-owner>@127.0.0.1:55433/postgres'
node backend/tests/adm-routes-pg/run.cjs
$env:SR02_PG_URL='postgresql://<synthetic-owner>@127.0.0.1:55433/postgres'
node backend/tests/sr02-pg/run.cjs
$env:SR01X_PG_URL='postgresql://<synthetic-owner>@127.0.0.1:55433/postgres'
node backend/tests/sr01-closeout-pg/run.cjs
```

8. For Organisation coverage, provision the separate disposable Organisation database and set `ORG_TEST_APP_URL` to its synthetic application URL. If unset, report the Organisation section as NOT RUN, never PASS.
9. Capture raw stdout/stderr, database identity, test counts and cleanup logs. Drop only runner-created databases, remove temporary credentials/HBA, stop the identified cluster and verify no runner database remains.

## Independent security assertions

- Shared-session denial: use a legacy transition token and assert central `403 SHARED_IDENTITY_NOT_AUTHORISED` before route-specific handlers.
- MFA: insert or provision only synthetic individual staff sessions with `mfa_verified_at`; verify missing/stale MFA is denied.
- Audit immutability: attempt UPDATE/DELETE/TRUNCATE on append-only audit tables and assert rejection; separately verify insert-time token redaction.
- MONEY_DISABLED: founder/staff money writes must return `403 MONEY_DISABLED`, while shared sessions must be denied centrally; assert no financial rows change.
- Cross-account/tenant: exercise positive same-tenant access and negative cross-account/cross-organisation requests with row-count/content-hash checks.

These are independent retest requirements. Prior agent-authored results remain evidence only until reproduced by the reviewer.

## `pending_referrals` correction proposal

Confirmed source defect:

- `backend/server.js:2986` creates `user_referral_profiles` without `pending_referrals`.
- `backend/server.js:3728` repeats `CREATE TABLE IF NOT EXISTS` with the column, which cannot alter an existing table.
- `backend/server.js:52623` updates `pending_referrals`, producing HTTP 500 on the earlier shape.

Proposed owner-managed additive migration, not implemented here:

```sql
ALTER TABLE public.user_referral_profiles
  ADD COLUMN IF NOT EXISTS pending_referrals INTEGER NOT NULL DEFAULT 0;
```

The migration must additionally verify existing type, nullability and default, be recorded in the immutable migration ledger, preserve counters, and refuse destructive rollback. Fresh bootstrap and legacy-table upgrade must both be tested. The route should remain disabled or fail closed until the migration precondition is satisfied.

Required tests: fresh schema, legacy schema upgrade, concurrent invite increments, authenticated 201, unauthenticated denial, malformed payload denial and no raw database error exposure.

## Restricted-role acceptance

The owner/bootstrap role may create or alter schema objects and install triggers. The serving role must not own the schema/table and must not have CREATE, ALTER, DROP, trigger DDL, role-membership escalation or migration privileges. It requires only the reviewed DML/read privileges for throttling and application tables.

Acceptance requires immutable version/checksum evidence, owner identity, preconditions, read-only runtime attestation, fail-closed startup on missing/incompatible objects, and proof that bootstrap credentials are not retained by the serving process.

## Cashfree status

`backend/hpay-cashfree-v8.cjs` is absent from this branch, local history and inspected remote refs. Cashfree provenance is therefore NOT VERIFIED. Acceptance requires an owner-supplied branch/SHA/blob, provider-native signature/timestamp/replay rules, raw-body verification ordering, idempotency behavior and offline negative tests. Generic HOWDI HMAC behavior is not sufficient.

## Independent review checklist

1. Verify bundle SHA-256 and `git bundle verify`.
2. Verify tip and base ancestry, then inspect the three-file fixture patch.
3. Reproduce the PG16 target identity and all three suite results.
4. Confirm the Organisation section is explicitly NOT RUN unless `ORG_TEST_APP_URL` is supplied.
5. Triage `pending_referrals` separately from F5-R1.
6. Verify restricted-role grants and owner-bootstrap separation.
7. Keep Q-004 NO-GO until independent runtime acceptance is recorded.
