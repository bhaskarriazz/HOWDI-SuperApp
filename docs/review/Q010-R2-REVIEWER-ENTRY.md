# Q-010-R2: independent reviewer entry

You are reviewing four security commits. They are **not merged and not deployed**.

**Your decision:** accept, or reject with findings. Q-010 closes only on your acceptance.

**Scope:** this document is all you need to start. The full handoff is in `docs/review/q010-r2/REVIEW-HANDOFF.md`.

| | |
|---|---|
| Code under review | HOWDI-SuperApp `claude/q010-r2-security-correction` @ `ca8e976e57bfca26aa135bddb085bb95ae3ac27c` |
| Base | `integration/batch-c-candidate-20261021` @ `86a17a74602c4031899db81f5e75bdcca18f5ff4` (unmerged) |
| Evidence | `claude/q010-r2-review-evidence` @ `727638dc305d8eeac65ad73eb61ffa32246d1723` (docs only). Verify with `cd docs/review/q010-r2 && sha256sum -c MANIFEST.sha256` (34 files). |
| Exact diffs | `docs/review/q010-r2/patches/0001–0004`. Applied to `86a17a7` they reproduce tree `5e9a0566…` (identical to `ca8e976`). |
| Size | 16 files, +609 / −51. No schema change, migration or new dependency. |

## 1. The four commits

| Commit | Finding | What changed | Check especially |
|---|---|---|---|
| `9aa99e5` | N1 | The legacy Security Center (`?legacy=1`) "End session" now uses `GET /api/auth/sessions/me` and `POST /api/auth/sessions/revoke {ref}`. The legacy `POST /api/security/sessions/:id/end` answers 410 after authentication; it used to answer `200` while the token stayed valid. | 410 only after authentication; no client caller left; revoke refuses the current device (409) and other accounts (404) |
| `d161679` | N2 | Works V8 `savePrivate` writes only inside `v8-private`: a temp file opened exclusively at 0600 (folder 0700), then an atomic rename. It previously wrote into the public `data/v8` and then renamed. | Nothing touches `MEDIA_DIR`; temp file removed on failure; public `saveMedia` unchanged |
| `562ea41` | N3 | Sign-out, expiry, missing token, password change, account close and account switch remove **only the departing account's** IndexedDB Vibe draft and story draft. Cleanup never creates the database; an interrupted release is retried at the next start. Zen R01 reads the owner-checked key. | No cross-account deletion; release runs before `howdiUser` is removed on every path |
| `ca8e976` | N2 completion | Legacy worker uploads and vendor KYC (the production stores) are written 0600 in 0700 folders; existing files are tightened at start. An audit assertion is added. | Best-effort chmod never throws; validation unchanged |

## 2. Database and file-system permissions

- **The code changes need no new database privilege.** N1 *removes* two writes (`UPDATE user_device_sessions`, `INSERT INTO user_account_activity`) from the legacy end route. Revocation reuses the existing `UPDATE user_sessions` in `/api/auth/sessions/revoke`. N2, N3 and `ca8e976` do no database work.
- **The test database must be disposable.** The suites register accounts and mutate rows. Never point them at a shared or production database.
- **Required role (pre-existing, not introduced by R2).**
  - Server boot creates and alters the schema and runs `CREATE EXTENSION IF NOT EXISTS pgcrypto` (`server.js:1657`), inside the same `try` block that creates `users`. Use a superuser, or the database owner on PostgreSQL 13+ (where pgcrypto is trusted). Recorded runs used `postgres` on PostgreSQL 16.15 with trust authentication on 127.0.0.1.
  - The new suites also write test fixtures directly: `INSERT INTO user_device_sessions`, `INSERT INTO howdi_connect_profiles`. They read `user_sessions`, `works_worker_applications` and `howdi_admin_security_audit`.
- **File-system.** The server process must own `backend/data/` and `backend/private_uploads/`. The start-up chmod is best-effort: if the process doesn't own them, permissions stay as they were and nothing fails. Check this on your host.

## 3. Regression commands (from a checkout of `ca8e976`)

```bash
npm ci --ignore-scripts && (cd backend && npm install --no-save --ignore-scripts)
# disposable PostgreSQL 16 on :54330 (initdb/pg_ctl as an unprivileged OS user)
psql -h 127.0.0.1 -p 54330 -U postgres -c 'CREATE DATABASE q010_review_preview'   # name must end in _preview
cd backend
export ADMIN_USERNAME=q010-admin ADMIN_PASSWORD="Review!$(openssl rand -hex 8)" HOWDI_ADMIN_SHARED_ALLOWED=1 HOWDI_WORKS_PREVIEW=1 HOWDI_PREVIEW_SANDBOX=1
STAGE2B_PG_URL=postgresql://postgres@127.0.0.1:54330/q010_review_preview node tests/stage2b-pg/run.cjs   # expect PASS 01–10 (09: 17, 10: 21)
node tests/works-v8-private-storage.test.cjs && node tests/kyc-private-permissions.test.cjs             # 6 + 4
cd ../apps/customer
node --test tests/*.test.mjs src/*.test.mjs src/components/*.test.mjs   # 364 pass, 3 fail (pre-existing search), 3 skipped (esbuild)
npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node tests/zen-states.browser.mjs           # 88/88 (also zen-spark-sp02 36/36, zen-learn-l03 44/44)
```

The shared-admin and preview variables are needed only for suite 10 Part B (the real Works upload) and its admin positive control. They are synthetic, local values: never reuse real credentials.

## 4. Negative tests (what must be refused)

| Area | Negative case | Test |
|---|---|---|
| Sessions | Ended token refused (401) on the session list, `/api/onboarding/state` and revoke; anonymous legacy end gets 401; another account cannot revoke (404) or get success from the legacy route (410) | `stage2b-pg/09` |
| KYC public exposure | Canaries in `v8-private`, `vendor_kyc_private` and `worker_applications` unreachable through 18 public and encoded-traversal URLs, signed out or as a customer | `stage2b-pg/10` Part A |
| KYC access | Anonymous, ordinary customer, the applicant via the admin route, and a customer token sent as an admin token: all refused; refused reads leave no view-audit entry; mismatched file refused (400) with no leftovers | `stage2b-pg/10` Part B |
| KYC disk | No write under the public media folder, even transiently; a failed rename leaves nothing; files 0600 | `works-v8-private-storage`, `kyc-private-permissions` |
| Local data | Another account's drafts survive A's sign-out; a mismatched stored profile is not trusted; no database is created; no IndexedDB (private mode) never throws | `q010r2-account-idb-release` (+ real-Chromium check in the evidence) |

**Positive controls** (the fix must not over-block):
- an authenticated admin still reads the document, and the read is audited;
- the owner's other device keeps working;
- the composer draft still appears in R01 (browser tests).

## 5. Original vs fixed

To reproduce, keep the new tests and restore the base sources:

```bash
git checkout 86a17a7 -- apps/customer/src backend/server.js backend/works-v8-support.cjs
```

| Test | Original | Fixed |
|---|---|---|
| `stage2b-pg/09` | 13 / **4 fail**: `200 "Device session ended"`, internal row id leaked, ended device still signed in | 17/17 |
| `stage2b-pg/10` | **fail**: ID photo mode 644 | 21/21 |
| `works-v8-private-storage` | **fail**: wrote into `data/v8` | 6/6 |
| `kyc-private-permissions` | **fail**: owner-only helper absent | 4/4 |
| `q010r2-account-idb-release` / `q010r2-legacy-security-sessions` | **fail** / 0 of 3 | 10/10 / 3/3 |

## 6. Known limitations (not fixed by these commits)

- **Draft cleanup has nothing to clean in practice (F2).** In production the client user object has no `id`, so Vibe and story drafts are never created. N3 cleanup is correct but currently has only legacy handle-keyed data to remove.
- **Offline revocation lag.** An offline device learns of a revocation only at its next session check.
- **Legacy routes kept.** `GET` and `POST /api/security/sessions` and the `user_device_sessions` table remain; only the end route was retired.
- **KYC data handling.** KYC files are not encrypted at rest, image metadata is kept, and there is no retention purge.
- **Out of scope.** Recorded separately in `SECURITY-FINDINGS.md`: F1 (`/api/teacher/portal` internal IDs), F2, F3.
- **Pre-existing failures.** The three search failures and two `account-status` failures fail identically on the base (see `TEST-FAILURE-CLASSIFICATION.md`).

## 7. Holds (unchanged by review)

No further Q-010 implementation is authorized. These remain on **HOLD** until their founder decisions:
- Q-009 activation;
- Q-007 integration;
- KYC migration and encryption;
- financial activation;
- deployment.

**Planning direction for the next batch** (not implemented):
- **F1:** remove unnecessary internal IDs from customer-facing teacher responses.
- **F2:** use a stable, opaque, account-scoped draft-owner reference, not the mutable handle. This corresponds to Option B in `SECURITY-FINDINGS.md` and supersedes the "Option A recommended" wording in that preserved file, which is left unchanged.
- **F3:** scope personal theme and customization by account; keep accessibility settings per device.
