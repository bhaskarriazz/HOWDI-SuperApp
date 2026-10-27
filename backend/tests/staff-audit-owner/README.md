# Staff-audit owner test (migration 0072)
Run on a DISPOSABLE PostgreSQL 16 database only.
1. Roles: `howdi_owner` (NOLOGIN, owns objects), `howdi_mig` (member of owner, runs migrations), `howdi_rt` (LOGIN, the application runtime; no membership, no ownership).
2. As the owner: `SET ROLE howdi_owner; \i backend/migrations/0072_admin_staff_audit_owner.up.sql`.
3. As the owner: `GRANT SELECT, INSERT ON howdi_staff_audit TO howdi_rt; GRANT USAGE, SELECT ON SEQUENCE howdi_staff_audit_id_seq TO howdi_rt;` (deployment must use the real runtime role name).
4. As `howdi_rt`: `\i runtime-privilege-matrix.sql`. Expected: T1 succeeds; T2–T10 and T14 fail; T11 returns false; T12 shows owner `howdi_owner`; T13 returns 1 row.
5. The current application boot DDL (ensureSchema in admin-staff.cjs) fails under `howdi_rt` (see boot-replay results). The runtime must stop issuing DDL before this migration is deployed.
