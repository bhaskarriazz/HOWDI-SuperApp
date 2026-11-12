# Q004 preview runtime ACL patch

Patch `Q004-2026-11-12-01` is a reversible, additive privilege correction for the existing `howdi_b0_preview` database. It contains no DDL and is not a numbered application migration. The Org runner records only `howdi_org` migrations; there is no authoritative public-schema migration ledger in this source tree. The database's `howdi_migration_readiness_v166b` is a readiness checklist, not a migration ledger.

ACL patch SHA256: `.up.sql` `AB5E23AFBC4E7D1B1DEA777EF14FFF56433332EAB66F52BB021621AD3544456A`; `.down.sql` `E387F4A71D21E2F57A7F01744F050A01A75CFCEE52F7E4D05275D226F5CCF973`.

Apply/audit only with the existing DBA credential through `work/run-db.ps1`, on the named preview database. The script refuses other databases/operators, unsafe runtime attributes, missing objects, owner drift, or RLS drift. The runtime role is never the DBA role. `.down.sql` is the exact privilege rollback. The application runtime gains no schema CREATE, role, migration, money, payment, dispatch, or emergency-dispatch authority.

The patch gives read-only access to the Learn customer/catalog queries and Connect public home/catalog data, narrowly scoped Connect cursor/public-reference operations, per-session Shop cart persistence (checkout remains disabled), and the session-guarded notification list/read actions. Notification INSERT privileges are column-limited; UPDATE privileges cover only `is_read` and `read_at`. The onboarding/persona state route receives SELECT only; this patch does not grant persona writes or role grants. Account-scoped Learn/Shop/notification rows continue to be queried with the authenticated session's user id; the integration tests and route guards remain required because the existing public tables do not use RLS.

`backend/migrations/0036_referral_schema_bootstrap.*.sql` remains **HOLD** and must not be run by this patch. `MONEY_DISABLED=true` remains enforced by the preview launcher and financial routes remain disabled.
