# Q-004-F5-R1 Evidence Support Package

Status: implementation hold; evidence support only. No production source, migration, grant or payment change is included.

## Preserved evidence

- Branch: `codex/q004-f5-backend-runtime-acceptance`
- Current local tip: `60e94ad9975c988a7c901792db9bc34280ce1381`
- Fixture correction: `806ef7a430304717b557114a45395a07fa89a3e7`
- F5 report: Drive file `1yJz9bJjSSYoXoO5aBEfJQYHF2Mv4TL4p`
- F5 manifest: Drive file `1goty_jyCDK6ZJJRMpxLUW_TUaam0Mhoe`
- R1 correction bundle: Drive file `1NKPq9R8NxoMAWF0D-5ByycIlGGPkOwcf`
- R1 correction patch: Drive file `1cWxpQr0wvrXkpclrINikPn7qizt3xQj5`

The correction branch and commits are local-only; no connected HOWDI GitHub ref exists for them. Independent review must use the Drive bundle/patch and the recorded SHA-256 values.

## Restricted-serving acceptance package

Owner bootstrap must create and attest `public.howdi_auth_throttle` with the exact SR-02 columns, composite primary key and `howdi_auth_throttle_updated_idx`. The serving role may have only `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on that table, plus sequence privileges only where a reviewed schema requires them. It must not own the schema/table or have `CREATE`, `ALTER`, `DROP`, trigger DDL, role membership escalation or migration privileges.

Acceptance requires an immutable migration ledger with version, preconditions, checksum, owner identity and rollback limitations; an owner/bootstrap run; read-only runtime attestation; fail-closed startup when objects, grants or trigger definitions are absent; and proof that bootstrap credentials are not retained by the serving process.

## `pending_referrals` proposal

The defect is confirmed at source level: `backend/server.js:2986` creates `user_referral_profiles` without `pending_referrals`, while a later duplicate `CREATE TABLE IF NOT EXISTS` at `backend/server.js:3728` includes it. The invite route updates the column at `backend/server.js:52623`, producing HTTP 500 on databases created from the earlier shape.

Proposed separate correction: one owner-managed additive migration that adds `pending_referrals INTEGER NOT NULL DEFAULT 0` only when absent, verifies type/nullability/default, and records an immutable checksum. The migration must run before enabling `/api/referrals/invite`; rollback must preserve existing counters and refuse destructive removal. Existing rows must be backfilled to zero only where NULL/absent semantics are proven. No migration is implemented or assigned here.

Required acceptance: fresh-database bootstrap, pre-existing legacy table upgrade, concurrent invite update, malformed/unauthenticated request denial, and authenticated HTTP 201 with counter increment. This remains a separate schema-owner decision.

## Cashfree provenance status

`backend/hpay-cashfree-v8.cjs` is absent from the current F5 tree, local Git history, local refs and the inspected remote branch inventory. The current source contains only generic cashfree route/test references; no native adapter implementation was found.

Before acceptance, the owner must provide the exact branch/SHA/blob and route wiring, then document Cashfree's provider-native signature input, timestamp tolerance, replay/idempotency key, raw-body verification order and failure mapping. Offline negative tests must cover altered body, bad signature, stale timestamp, replay and malformed payload. No generic HOWDI HMAC assumption may substitute for the provider contract.

## Independent review checklist

1. Verify the Drive patch/bundle SHA-256 and apply the three-file patch against `df6c223264a507a6859ac63c20850572ba5ab66e`.
2. Confirm only the three test files changed in the correction commit.
3. Reproduce 85/85, 137/137 and 84/84 on a positively identified disposable PG16 cluster.
4. Confirm the ORG_TEST_APP_URL section is explicitly skipped, not passed.
5. Inspect the `pending_referrals` source mismatch and classify it separately from F5-R1.
6. Verify no production source, grants, migrations or payment routing changed.
7. Keep restricted-role architecture and Cashfree provenance as independent gates.
