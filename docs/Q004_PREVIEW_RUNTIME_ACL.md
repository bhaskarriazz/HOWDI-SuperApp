# Q004 preview runtime ACL patch

Patch `Q004-2026-11-12-01` is a reversible, additive privilege correction for the existing `howdi_b0_preview` database. It contains no DDL and is not a numbered application migration. The Org runner records only `howdi_org` migrations; there is no authoritative public-schema migration ledger in this source tree. The database's `howdi_migration_readiness_v166b` is a readiness checklist, not a migration ledger.

ACL patch SHA256: `.up.sql` `AB5E23AFBC4E7D1B1DEA777EF14FFF56433332EAB66F52BB021621AD3544456A`; `.down.sql` `E387F4A71D21E2F57A7F01744F050A01A75CFCEE52F7E4D05275D226F5CCF973`.

Apply/audit only with the existing DBA credential through `work/run-db.ps1`, on the named preview database. The script refuses other databases/operators, unsafe runtime attributes, missing objects, owner drift, or RLS drift. The runtime role is never the DBA role. `.down.sql` is the exact privilege rollback. The application runtime gains no schema CREATE, role, migration, money, payment, dispatch, or emergency-dispatch authority.

The patch gives read-only access to the Learn customer/catalog queries and Connect public home/catalog data, narrowly scoped Connect cursor/public-reference operations, per-session Shop cart persistence (checkout remains disabled), and the session-guarded notification list/read actions. Notification INSERT privileges are column-limited; UPDATE privileges cover only `is_read` and `read_at`. The onboarding/persona state route receives SELECT only; this patch does not grant persona writes or role grants. Account-scoped Learn/Shop/notification rows continue to be queried with the authenticated session's user id; the integration tests and route guards remain required because the existing public tables do not use RLS.

`backend/migrations/0036_referral_schema_bootstrap.*.sql` remains **HOLD** and must not be run by this patch. `MONEY_DISABLED=true` remains enforced by the preview launcher and financial routes remain disabled.

## Supplemental minimal offer and read ACL delta — 2026-11-14

Status: **APPLIED AND VERIFIED** in the isolated `howdi_b0_preview` database under the Founder’s conditional authorization. This is an additive privilege correction, not a schema migration. No Node/PostgreSQL service was restarted; migration 0036 was not run; no payment, Admin activation, deployment, canonical merge, or wishlist grant change occurred.

Execution target was checked in memory against `127.0.0.1:55433/howdi_b0_preview`. The approved owner credential target was `HOWDI-Q004-Recovery-Owner-DATABASE_URL`; session identity was `howdi_q004_restore_operator`, with `SET LOCAL ROLE howdi_b0_dba`. Secret values and connection strings were not written to evidence.

### Executable preconditions and before state

The read-only preflight and transaction wrapper checked target database/loopback/port/session/effective owner; restricted runtime role flags and memberships; database CONNECT; public schema USAGE with CREATE denied; exact table/sequence owners and relkinds; RLS/FORCE RLS state; required columns; all existing table and column rights for the six target objects and wishlist; and the recorded before-state privilege snapshot. The apply transaction recalculated the full snapshot after `SET LOCAL ROLE`, normalized only the transaction `read_only` flag from `on` (preflight) to `off` (the approved write transaction), and required byte-for-byte equality of the normalized snapshot before granting.

The offer-impression source review used canonical source `2bc0502a80aaea76f0a7bdd991a805b2c0329f66`, `backend/server.js` blob `524291c78fb67ec2caa55513a387d8906fc5f9f7`. Six static checks confirmed the route takes `userId` only from the authenticated session, rejects missing/non-positive/non-integer session identity, does not read a caller-supplied `user_id`/`userId`, and inserts with `[offerId, userId, eventType]`. This was a source-contract check, not a live two-account route test.

Before-state privilege snapshot digest: `641a2fa47f4388ee8d97d765dc51605cc655175999972260d60482601b4c0888`. Raw evidence file SHA-256: `before-state-snapshot.json` `c2c70df3987b33fc4d93f0462d9af89fbe58f2d0fbfea43dd662a025483f4a63`. The wishlist state in that snapshot was preserved exactly: table DELETE only; column SELECT on `user_id`, `product_id`, `created_at`; column INSERT on `user_id`, `product_id`, `product_name`, `product_data`, `updated_at`; column UPDATE on `updated_at`; all other captured table/column privileges false.

### Exact applied delta

All six statements were executed in one transaction after the guards passed:

```sql
GRANT SELECT (id,title,description,offer_type,badge,promo_code,terms,audience,starts_at,ends_at,priority,is_active,created_at) ON TABLE public.howdi_offers TO howdi_b0_runtime;
GRANT SELECT (offer_id,rule_type,rule_value) ON TABLE public.howdi_offer_target_rules TO howdi_b0_runtime;
GRANT INSERT (offer_id,user_id,event_type) ON TABLE public.howdi_offer_impressions TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE public.howdi_offer_impressions_id_seq TO howdi_b0_runtime;
GRANT SELECT (id,quote_text,author) ON TABLE public.howdi_connect_daily_quotes TO howdi_b0_runtime;
GRANT SELECT (blocker_user_id,blocked_creator_user_id) ON TABLE public.vibe_creator_blocks TO howdi_b0_runtime;
```

COMMIT receipt: transaction `870`, `2026-11-14T17:06:48.629Z`; session user `howdi_q004_restore_operator`; effective owner `howdi_b0_dba`. Receipt SHA-256: `781843fc847f8120ed2a5feec3b02869bec32ae425275fca184d53ace97e3d72`. The expected preflight digest is `641a2fa47f4388ee8d97d765dc51605cc655175999972260d60482601b4c0888`; the raw in-transaction digest is `448d903c332733f3262555b8910837404e87a359bec360f42a176449ec00ebb1` because the transaction is writable. The wrapper normalized that one setting and confirmed the full privilege snapshot otherwise matched before executing the GRANT statements.

### Fresh restricted-runtime verification

A fresh read-only connection using the already-approved `HOWDI-Q004-Recovery-Runtime-DATABASE_URL` authenticated as `howdi_b0_runtime` on the expected loopback/database. It verified the six column-scoped grants and sequence USAGE; the runtime role remained LOGIN/INHERIT, non-superuser, with CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS false and no memberships; public schema CREATE remained false. Offer definition writes, target-rule writes, impression UPDATE/DELETE and sequence SELECT/UPDATE remained denied. Four safe SELECT probes used `LIMIT 0` inside a read-only transaction, which was rolled back. Wishlist effective privileges matched the saved before state exactly. Verification artifact SHA-256: `ad39949568364671dd7acc0a8a854717c01295c76800df0c1e829c94b18ae85f`.

The first post-check attempt used the separate legacy `HOWDI-Q004-Backend-DATABASE_URL` target and returned SQLSTATE `28000`; no credential was changed. The check was completed using the previously approved recovery-runtime target above. This does not establish the backend launcher’s current credential path or service health.

### Before-state-aware rollback (prepared; not executed)

Do not run a blanket revoke or the older full ACL helper. If a separately authorized rollback is needed, first take a fresh owner-context snapshot and require that the database/session/role/object/RLS checks still match, the current target-object privilege state is exactly the six grants above with no additional rights, grant provenance is `howdi_b0_dba`, and the complete wishlist privilege vector still equals the before-state values recorded above. If any check differs, stop and review the live delta. In one owner-context transaction, revoke only the exact column/sequence grants introduced here:

```sql
BEGIN;
SET LOCAL ROLE howdi_b0_dba;
REVOKE SELECT (id,title,description,offer_type,badge,promo_code,terms,audience,starts_at,ends_at,priority,is_active,created_at) ON TABLE public.howdi_offers FROM howdi_b0_runtime GRANTED BY howdi_b0_dba;
REVOKE SELECT (offer_id,rule_type,rule_value) ON TABLE public.howdi_offer_target_rules FROM howdi_b0_runtime GRANTED BY howdi_b0_dba;
REVOKE INSERT (offer_id,user_id,event_type) ON TABLE public.howdi_offer_impressions FROM howdi_b0_runtime GRANTED BY howdi_b0_dba;
REVOKE USAGE ON SEQUENCE public.howdi_offer_impressions_id_seq FROM howdi_b0_runtime GRANTED BY howdi_b0_dba;
REVOKE SELECT (id,quote_text,author) ON TABLE public.howdi_connect_daily_quotes FROM howdi_b0_runtime GRANTED BY howdi_b0_dba;
REVOKE SELECT (blocker_user_id,blocked_creator_user_id) ON TABLE public.vibe_creator_blocks FROM howdi_b0_runtime GRANTED BY howdi_b0_dba;
-- Re-run the full post-state/rollback guard; COMMIT only if only this delta was removed and wishlist still matches.
COMMIT;
```

The `GRANTED BY howdi_b0_dba` clause scopes each revoke to grants made by that grantor; PostgreSQL documents this form for column, table and sequence privileges. [PostgreSQL 16 REVOKE](https://www.postgresql.org/docs/16/sql-revoke.html). The rollback has not been run and no rollback is currently indicated by the passing post-check.

### Local execution evidence files

These execution-only artifacts remain under `work/q004-acl-execution/` in the shared workspace; they are not credentials and contain no connection-string values:

- `q004-acl-preflight.cjs` SHA-256 `8cb15cb917b074c8ec94dc1b7f5bb42c19bb7f63d53387aad73cefdc65b0815a`
- `q004-acl-apply.cjs` SHA-256 `67004b52dd6978a6b765d815f6a73ef63707ca45ef6bd31df318df241d94154b`
- `q004-acl-verify-runtime.cjs` SHA-256 `fe9fe1ddde809919f8432c34af1f5a8bf4572a20963abb912f68b4a834b75d2a`
- `read-owner-dsn.ps1` SHA-256 `c68ca623a74dba3319f4f300a6852960b5228ac775251b67ecce38beb211ef2d`
- `read-runtime-dsn.ps1` SHA-256 `c01536e6c9ca5e516c65f8bed743e200611100ee34b000c7c0210c9fe2ed04c0`

Q-004 application acceptance remains separate: no live authenticated API or hosted test was performed by this ACL change.
