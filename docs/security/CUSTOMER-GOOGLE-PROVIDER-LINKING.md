# Customer Google provider identity and linking contract

Status: source implementation and schema proposal only. Migration `0045_customer_auth_identities` has not been applied. No persistent database was modified.

## Identity key

Google sign-in resolves an existing HOWDI account by the verified OIDC tuple `(provider='google', issuer='https://accounts.google.com', subject=ID-token sub)`. The Google subject is not returned to the client and is not written to logs. Provider email is not stored in the link table.

An unbound Google subject whose verified email matches an existing HOWDI account returns `409 GOOGLE_ACCOUNT_LINK_REQUIRED`; matching email alone cannot merge or take over an account. A new Customer with no matching HOWDI email is created in one transaction with its provider identity. The unique provider/issuer/subject constraint prevents one Google identity from binding to two accounts. A second Google identity for one HOWDI account is also rejected.

## Explicit link flow

1. The signed-in Customer calls `POST /api/auth/google/link/start` with the existing bearer session. The server resolves the actor from that session; the request has no user ID or role field.
2. The server requires a current server-issued session ID, the provider identity schema, and configured Google OAuth. It creates a one-time state, nonce, and PKCE verifier, then returns `authorization_url` as JSON. It does not set a cross-origin cookie: the initiation request is authorized by the explicit HOWDI Bearer session, which is already permitted by the API CORS policy.
3. The existing Google callback verifies one-time state, PKCE exchange, OIDC signature, audience, nonce and verified email. It rechecks that the original HOWDI session remains active and unexpired before writing the provider link.
4. The server inserts the verified subject for the state-bound user in one transaction. Existing bindings to another user or a different Google subject fail with `409`; linking does not issue or switch the HOWDI session.

The current Customer auth component displays safe account-link guidance and success/error notices. A settings-screen control that calls the link-start API is still required for a complete customer-facing linking journey; the login page no longer claims that a settings control already exists.

## Migration and privileges

`backend/migrations/0045_customer_auth_identities.up.sql` creates one private table with no email or token columns. `backend/migrations/0045_customer_auth_identities.down.sql` refuses to drop the table while any link rows remain. Migration `0036` is not edited or executed.

Before applying the migration, the database owner must verify the actual serving pool role and confirm the target, migration history, `users(id)` type/ownership, existing table/sequence names and migration `0045` availability. The reviewed delta grants `SELECT, INSERT` on `customer_auth_identities`, `USAGE` on its sequence, and `INSERT` on `user_security_events` plus `USAGE` on its sequence so the provider link and its minimal audit event commit atomically. The runtime role receives no `UPDATE`, `DELETE`, `CREATE`, or owner rights on these objects. The source-role and current ACL probe confirmed the serving role is `howdi_b0_runtime`; it currently has no table privileges on `user_security_events` but does have sequence `USAGE`, so this proposed grant is required before provider linking can pass its audit gate. Do not apply grants on the persistent database under this source authorization.

No RLS policy is claimed or added: this table is only queried by the backend using its service role, and a trusted per-request database identity-context mechanism is not present in the existing runtime contract. The table is revoked from `PUBLIC`; the verified runtime role requires the narrow grants above. DB owner should review the role's inherited schema/table privileges before migration approval.

## Operational gates

- Read-only probe on 22 Nov 2026 confirmed PostgreSQL 16.0.15 at the approved loopback endpoint. The live Node pool was sampled as `howdi_b0_runtime` on `howdi_b0_preview` from loopback; `server.js` constructs the pool from `DATABASE_URL`, has no `SET ROLE` statement, and the role has no `role` session override. Its role attributes are `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, `NOBYPASSRLS`; it has no role memberships. An idle-time probe can see zero pool sessions, so the captured runtime sample was taken during the read-only `/api/db-test` traffic burst. The probe made no database changes.
- The live auth schema confirms `users.id` is `BIGINT` and `user_sessions.id` is `UUID`; the provider-link migration FK uses `BIGINT` accordingly, and the link-session validator now accepts the existing UUID session contract rather than coercing it to a number.
- The effective existing `howdi_b0_runtime` ACL on `howdi_b0_preview` has `SELECT, INSERT, UPDATE` on `users` (no `DELETE`), CRUD on `user_sessions`, `howdi_connect_profiles`, and `customer_email_verification_tokens`, but no table privilege on `user_security_events`; it has sequence `USAGE` there. The proposed migration adds only `INSERT` on `user_security_events` (plus id-sequence `USAGE`) for atomic link audit. This delta is not applied.
- The candidate disposable database `cw2_q004_r48_customer_auth_20261122_preview` was absent. The preserved Wave 5 databases and persistent `howdi_b0_preview` were present and were not used for fixtures. `HOWDI_CUSTOMER_AUTH_TEST_PG_URL` is unset, so the six existing PostgreSQL auth checks remain skipped.
- The currently loaded loopback HBA rules allow `howdi_b0_runtime` only on `howdi_b0_preview`; the next rule rejects other loopback database/user pairs. The proposed disposable target therefore needs this exact reviewed rule before the reject:
  `host cw2_q004_r48_customer_auth_20261122_preview howdi_b0_runtime 127.0.0.1/32 scram-sha-256`
  No HBA file was changed or reloaded.
- Migration and runtime grants require separate DB-owner authorization and must first be exercised on the fresh disposable customer-schema database above. Its intended owner is `howdi_b0_dba`; that role is `NOLOGIN` and does not have `CREATEDB`. The approved recovery operator credential has elevated PostgreSQL attributes, so it was used only for the read-only probe; no creation/DDL authorization is implied.
- The R4.8 auth test gate now allows only `HOWDI_CUSTOMER_AUTH_TEST_PG_URL` targeting `cw2_q004_r48_customer_auth_20261122_preview` on `127.0.0.1:55433` as `howdi_b0_runtime`. It blocks `howdi_b0_preview`, both preserved Wave 5 databases, other hosts/ports, and the owner role before opening fixtures.
- The existing customer-public-v1 schema manifest remains `BLOCKED_SCHEMA_CONTRACT_CONFLICTS` and has no accepted initialization SQL. Do not run the full `server.js` bootstrap against a fresh database. The test DB owner must provide a pinned, reviewed schema-only baseline for the auth tables the suite touches before applying `0037`/`0045`.
- Apply `0045_customer_auth_identities` only in that disposable database. The six existing email-auth database checks also require the existing `0037_customer_email_verification` up migration; it has no down file, so rollback must drop only the guarded disposable database after evidence capture rather than attempt partial schema rollback. No extension is required by migration `0045` itself.
- Verify uniqueness races and link transactions on PostgreSQL; source mocks are not database acceptance.
- OAuth state is currently process-local, like the existing Google login flow. It requires same-process callback routing; multi-instance deployments need sticky routing or a separately reviewed durable OAuth-state contract.
- Before hosted acceptance, confirm the OAuth start/callback reach the same backend state store and that the signed-in Account Security UI calls the link-start endpoint.
- Existing Customer email/phone/password and session paths remain unchanged. No Admin identity or recovery tables are reused.
